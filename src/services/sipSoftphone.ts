import {
  Invitation,
  Inviter,
  Registerer,
  RegistererState,
  Session,
  SessionState,
  UserAgent,
} from 'sip.js';
import { getSipWebSocketUrl, requestSipSession } from './telephonyClient';

export type SoftphoneConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'registered'
  | 'error';

export type SoftphoneCallState =
  | 'idle'
  | 'establishing'
  | 'ringing'
  | 'connected'
  | 'terminating';

export interface SipSoftphoneConfig {
  sipUri: string;
  authorizationUsername: string;
  authorizationPassword: string;
  displayName?: string;
  wsServer?: string;
  sessionTargetUri?: string;
  iceServers?: RTCIceServer[];
}

export interface SoftphoneSnapshot {
  connectionState: SoftphoneConnectionState;
  callState: SoftphoneCallState;
  isMuted: boolean;
  isOnHold: boolean;
  micPermission: 'unknown' | 'granted' | 'denied';
  lastError: string | null;
}

type Listener = (snapshot: SoftphoneSnapshot) => void;

/**
 * Singleton WebRTC/SIP.js Softphone Manager.
 * Persists across React route changes so active calls are never dropped during navigation.
 * Connects strictly over Secure WebSocket (wss://sip.crmos.one/ws) to Asterisk PJSIP.
 */
class SipSoftphoneManager {
  private userAgent: UserAgent | null = null;
  private registerer: Registerer | null = null;
  private activeSession: Session | null = null;
  private remoteAudio: HTMLAudioElement | null = null;
  private listeners = new Set<Listener>();

  private state: SoftphoneSnapshot = {
    connectionState: 'disconnected',
    callState: 'idle',
    isMuted: false,
    isOnHold: false,
    micPermission: 'unknown',
    lastError: null,
  };

  public getSnapshot(): SoftphoneSnapshot {
    return { ...this.state };
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<SoftphoneSnapshot>): void {
    this.state = { ...this.state, ...patch };
    const snap = this.getSnapshot();
    this.listeners.forEach((l) => l(snap));
  }

  private ensureAudioElement(): HTMLAudioElement | null {
    if (typeof document === 'undefined') return null;
    if (!this.remoteAudio) {
      const audio = document.createElement('audio');
      audio.autoplay = true;
      audio.setAttribute('playsinline', 'true');
      audio.style.display = 'none';
      document.body.appendChild(audio);
      this.remoteAudio = audio;
    }
    return this.remoteAudio;
  }

  /**
   * Unlocks microphone & iOS Safari audio output inside a user gesture.
   */
  public async ensureAudioReady(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.emit({ micPermission: 'denied', lastError: 'WebRTC audio wordt niet ondersteund in deze browser.' });
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      const audio = this.ensureAudioElement();
      if (audio) {
        audio.play().catch(() => {
          // Safe ignore before media stream arrives
        });
      }
      this.emit({ micPermission: 'granted', lastError: null });
      return true;
    } catch {
      this.emit({
        micPermission: 'denied',
        lastError: 'Microfoontoegang geweigerd. Sta microfoon toe voor CRMos telefonie.',
      });
      return false;
    }
  }

  public async connect(config: SipSoftphoneConfig): Promise<void> {
    await this.disconnect();

    const uri = UserAgent.makeURI(config.sipUri);
    if (!uri) {
      this.emit({ connectionState: 'error', lastError: 'Ongeldige SIP URI ontvangen.' });
      return;
    }

    this.emit({ connectionState: 'connecting', lastError: null });
    const wsServer = config.wsServer || getSipWebSocketUrl();

    const ua = new UserAgent({
      uri,
      displayName: config.displayName,
      authorizationUsername: config.authorizationUsername,
      authorizationPassword: config.authorizationPassword,
      transportOptions: {
        server: wsServer,
        connectionTimeout: 10,
      },
      sessionDescriptionHandlerFactoryOptions: {
        peerConnectionConfiguration: {
          iceServers: config.iceServers && config.iceServers.length > 0
            ? config.iceServers
            : [{ urls: 'stun:stun.l.google.com:19302' }],
        },
      },
      delegate: {
        onInvite: (invitation: Invitation) => {
          this.attachSession(invitation);
          void invitation.accept();
        },
      },
    });

    const registerer = new Registerer(ua);
    registerer.stateChange.addListener((regState: RegistererState) => {
      if (regState === RegistererState.Registered) {
        this.emit({ connectionState: 'registered', lastError: null });
      } else if (regState === RegistererState.Terminated) {
        this.emit({ connectionState: 'disconnected' });
      }
    });

    this.userAgent = ua;
    this.registerer = registerer;

    try {
      await ua.start();
      await registerer.register();
    } catch (err) {
      this.emit({
        connectionState: 'error',
        lastError: err instanceof Error ? err.message : 'Kon niet verbinden met SIP WebSocket.',
      });
    }
  }

  /**
   * Requests ephemeral per-agent WebRTC credentials from telephony.crmos.one,
   * connects SIP.js over WSS, and opens the persistent Stasis agent audio bridge.
   */
  public async ensureRegisteredWithBackend(
    idToken: string,
    organizationId?: string,
    displayName?: string
  ): Promise<boolean> {
    const audioOk = await this.ensureAudioReady();
    if (!audioOk) return false;

    if (this.state.connectionState === 'registered' && this.userAgent) {
      return true;
    }

    const session = await requestSipSession(idToken, organizationId);
    if (
      !session.ok ||
      !session.sipUri ||
      !session.authorizationUsername ||
      !session.authorizationPassword
    ) {
      this.emit({
        connectionState: 'error',
        lastError: session.reason || 'Geen geldige WebRTC SIP-sessie ontvangen.',
      });
      return false;
    }

    await this.connect({
      sipUri: session.sipUri,
      authorizationUsername: session.authorizationUsername,
      authorizationPassword: session.authorizationPassword,
      displayName,
      wsServer: session.wsServer,
      sessionTargetUri: session.sessionTargetUri,
      iceServers: session.iceServers,
    });

    if (this.state.connectionState === 'registered' && session.sessionTargetUri && !this.activeSession) {
      await this.dialSipTarget(session.sessionTargetUri).catch(() => {});
    }

    return this.state.connectionState === 'registered';
  }

  public async disconnect(): Promise<void> {
    try {
      if (this.activeSession) {
        await this.hangup();
      }
      if (this.registerer) {
        await this.registerer.unregister().catch(() => {});
      }
      if (this.userAgent) {
        await this.userAgent.stop().catch(() => {});
      }
    } finally {
      this.registerer = null;
      this.userAgent = null;
      this.emit({
        connectionState: 'disconnected',
        callState: 'idle',
        isMuted: false,
        isOnHold: false,
      });
    }
  }

  private attachRemoteMedia(session: Session): void {
    const audioEl = this.ensureAudioElement();
    if (!audioEl) return;
    const sdh = session.sessionDescriptionHandler as
      | { peerConnection?: RTCPeerConnection }
      | undefined;
    const pc = sdh?.peerConnection;
    if (!pc) return;

    const remoteStream = new MediaStream();
    pc.getReceivers().forEach((receiver) => {
      if (receiver.track && receiver.track.kind === 'audio') {
        remoteStream.addTrack(receiver.track);
      }
    });
    audioEl.srcObject = remoteStream;
    void audioEl.play().catch(() => {});
  }

  private attachSession(session: Session): void {
    this.activeSession = session;
    session.stateChange.addListener((nextState: SessionState) => {
      switch (nextState) {
        case SessionState.Establishing:
          this.emit({ callState: 'establishing' });
          break;
        case SessionState.Established:
          this.attachRemoteMedia(session);
          this.emit({ callState: 'connected', isMuted: false, isOnHold: false });
          break;
        case SessionState.Terminating:
          this.emit({ callState: 'terminating' });
          break;
        case SessionState.Terminated:
          this.activeSession = null;
          this.emit({ callState: 'idle', isMuted: false, isOnHold: false });
          break;
      }
    });
  }

  public async dialSipTarget(targetSipUri: string): Promise<boolean> {
    if (!this.userAgent) {
      this.emit({ lastError: 'Softphone is niet verbonden met Asterisk WSS.' });
      return false;
    }
    const target = UserAgent.makeURI(targetSipUri);
    if (!target) {
      this.emit({ lastError: 'Ongeldig SIP-doeladres.' });
      return false;
    }
    const inviter = new Inviter(this.userAgent, target, {
      sessionDescriptionHandlerOptions: {
        constraints: { audio: true, video: false },
      },
    });
    this.attachSession(inviter);
    await inviter.invite();
    return true;
  }

  public setMuted(muted: boolean): void {
    const sdh = this.activeSession?.sessionDescriptionHandler as
      | { peerConnection?: RTCPeerConnection }
      | undefined;
    const pc = sdh?.peerConnection;
    if (pc) {
      pc.getSenders().forEach((sender) => {
        if (sender.track && sender.track.kind === 'audio') {
          sender.track.enabled = !muted;
        }
      });
    }
    this.emit({ isMuted: muted });
  }

  public async setHold(hold: boolean): Promise<void> {
    if (!this.activeSession) return;
    try {
      await this.activeSession.invite({
        sessionDescriptionHandlerModifiers: hold
          ? [
              (desc) => {
                if (desc.sdp) {
                  desc.sdp = desc.sdp.replace(/a=sendrecv/g, 'a=sendonly');
                }
                return Promise.resolve(desc);
              },
            ]
          : [],
      });
      this.emit({ isOnHold: hold });
    } catch {
      // Ignore hold renegotiation failure if session already ending
    }
  }

  public async sendDtmf(tone: string): Promise<void> {
    if (!this.activeSession || !/^[0-9*#A-D]$/.test(tone)) return;
    try {
      await this.activeSession.info({
        requestOptions: {
          body: {
            contentDisposition: 'render',
            contentType: 'application/dtmf-relay',
            content: `Signal=${tone}\r\nDuration=160\r\n`,
          },
        },
      });
    } catch {
      // Ignore DTMF errors on closed sessions
    }
  }

  public async hangup(): Promise<void> {
    const session = this.activeSession;
    if (!session) return;
    try {
      if (session.state === SessionState.Established) {
        await session.bye();
      } else if (session instanceof Inviter && session.state === SessionState.Establishing) {
        await session.cancel();
      }
    } finally {
      this.activeSession = null;
      this.emit({ callState: 'idle', isMuted: false, isOnHold: false });
    }
  }
}

export const sipSoftphone = new SipSoftphoneManager();
