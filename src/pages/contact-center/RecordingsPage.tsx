import { useEffect, useRef, useState } from 'react';
import { Headphones, LoaderCircle, Lock, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { auth, onAuthStateChanged } from '@/lib/firebase';
import { getRecordingAudio, getRecordings, RecordingRequestError, type RecordingSummary } from '@/services/recordingsClient';
import { useAuthStore } from '@/stores/authStore';

type ListState =
  | { kind: 'loading' }
  | { kind: 'unavailable'; message: string }
  | { kind: 'ready'; recordings: RecordingSummary[]; nextCursor: string | null };

const dateFormat = new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium', timeStyle: 'short' });
function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function requestError(error: unknown, audio = false): string {
  if (error instanceof RecordingRequestError) {
    if (error.status === 401) return 'Je sessie is verlopen. Log opnieuw in.';
    if (error.status === 403) return 'Je hebt geen toegang tot deze opnames.';
    if (audio && error.status === 404) return 'Deze opname is niet meer beschikbaar.';
    if (audio && error.status === 429) return 'Er wordt al een opname opgehaald. Probeer het zo opnieuw.';
  }
  return audio ? 'De opname kon niet worden geladen. Probeer het opnieuw.' : 'Opnames zijn momenteel niet beschikbaar.';
}

export function RecordingsPage() {
  const uid = useAuthStore((state) => state.user?.id);
  const orgId = useAuthStore((state) => state.organization?.id ?? state.user?.org_id);
  return uid ? <RecordingLibrary key={`${uid}:${orgId ?? ''}`} uid={uid} /> : null;
}

function RecordingLibrary({ uid }: { uid: string }) {
  const [list, setList] = useState<ListState>({ kind: 'loading' });
  const [refresh, setRefresh] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState('');
  const firstPageRequest = useRef<AbortController | null>(null);
  const nextPageRequest = useRef<AbortController | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [active, setActive] = useState<{ id: string; url: string } | null>(null);
  const [error, setError] = useState('');
  const playingRequest = useRef<AbortController | null>(null);
  const objectUrl = useRef<string | null>(null);

  function releaseAudio() {
    playingRequest.current?.abort();
    playingRequest.current = null;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
  }

  useEffect(() => {
    const controller = new AbortController();
    firstPageRequest.current = controller;
    const timeout = window.setTimeout(() => {
      controller.abort();
      setList({ kind: 'unavailable', message: 'Opnames zijn momenteel niet beschikbaar.' });
    }, 15_000);
    void getRecordings(uid, controller.signal).then(
      (page) => { if (!controller.signal.aborted) setList({ kind: 'ready', ...page }); },
      (reason) => { if (!controller.signal.aborted) setList({ kind: 'unavailable', message: requestError(reason) }); },
    ).finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
      if (firstPageRequest.current === controller) firstPageRequest.current = null;
    };
  }, [uid, refresh]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user?.uid === uid) return;
      firstPageRequest.current?.abort();
      nextPageRequest.current?.abort();
      playingRequest.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
      setActive(null);
      setLoadingId(null);
      setList({ kind: 'unavailable', message: 'Je sessie is verlopen. Log opnieuw in.' });
    });
    return () => {
      unsubscribe();
      nextPageRequest.current?.abort();
      playingRequest.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    };
  }, [uid]);

  function reload() {
    releaseAudio();
    nextPageRequest.current?.abort();
    nextPageRequest.current = null;
    setLoadingMore(false);
    setListError('');
    setLoadingId(null);
    setActive(null);
    setError('');
    setList({ kind: 'loading' });
    setRefresh((value) => value + 1);
  }

  async function more() {
    if (list.kind !== 'ready' || !list.nextCursor || nextPageRequest.current) return;
    const cursor = list.nextCursor;
    const controller = new AbortController();
    nextPageRequest.current = controller;
    setLoadingMore(true);
    setListError('');
    const timeout = window.setTimeout(() => {
      if (nextPageRequest.current === controller) {
        controller.abort();
        setListError('De volgende opnames zijn niet beschikbaar. Probeer het opnieuw.');
      }
    }, 15_000);
    try {
      const page = await getRecordings(uid, controller.signal, cursor);
      if (controller.signal.aborted) return;
      setList((current) => {
        if (current.kind !== 'ready' || current.nextCursor !== cursor) return current;
        const recordings = new Map(current.recordings.map((item) => [item.id, item]));
        for (const item of page.recordings) recordings.set(item.id, item);
        return { kind: 'ready', recordings: [...recordings.values()], nextCursor: page.nextCursor };
      });
    } catch (reason) {
      if (!controller.signal.aborted) setListError(requestError(reason));
    } finally {
      window.clearTimeout(timeout);
      if (nextPageRequest.current === controller) {
        nextPageRequest.current = null;
        setLoadingMore(false);
      }
    }
  }

  async function prepareAudio(id: string) {
    releaseAudio();
    setActive(null);
    setError('');
    setLoadingId(id);
    const controller = new AbortController();
    playingRequest.current = controller;
    const timeout = window.setTimeout(() => {
      if (playingRequest.current !== controller) return;
      controller.abort();
      setError('De opname reageert niet. Probeer het opnieuw.');
      setLoadingId(null);
      playingRequest.current = null;
    }, 120_000);
    try {
      const blob = await getRecordingAudio(id, uid, controller.signal);
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      objectUrl.current = url;
      setActive({ id, url });
    } catch (reason) {
      if (!controller.signal.aborted) setError(requestError(reason, true));
    } finally {
      window.clearTimeout(timeout);
      if (playingRequest.current === controller) {
        playingRequest.current = null;
        setLoadingId(null);
      }
    }
  }

  return (
    <section className="space-y-5 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Opnames</h1>
          <p className="mt-1 text-sm text-muted-foreground">Luister opnames terug waarvoor je toegang hebt.</p>
        </div>
        <Button type="button" variant="outline" onClick={reload} disabled={list.kind === 'loading'}>
          <RefreshCw className="mr-2 size-4" aria-hidden="true" />
          Verversen
        </Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="size-4" aria-hidden="true" />
            Gespreksopnames
          </CardTitle>
        </CardHeader>
        <CardContent>
          {list.kind === 'loading' && <p role="status" className="text-sm text-muted-foreground">Opnames laden…</p>}
          {list.kind === 'unavailable' && <p role="alert" className="text-sm text-muted-foreground">{list.message}</p>}
          {list.kind === 'ready' && list.recordings.length === 0 && !list.nextCursor && (
            <p className="text-sm text-muted-foreground">Er zijn nog geen opnames waarvoor je toegang hebt.</p>
          )}
          {listError && <p role="alert" className="mb-3 text-sm text-destructive">{listError}</p>}
          {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
          {list.kind === 'ready' && list.recordings.length > 0 && (
            <ul className="divide-y">
              {list.recordings.map((entry) => (
                <li key={entry.id} className="space-y-3 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <p className="font-medium">{entry.direction === 'outbound' ? 'Uitgaand gesprek' : 'Inkomend gesprek'}</p>
                      <p className="text-xs text-muted-foreground">
                        {dateFormat.format(entry.recordedAtMs)} · {formatDuration(entry.durationSeconds)}
                      </p>
                    </div>
                    {active?.id !== entry.id && (
                      <Button type="button" variant="outline" size="sm" disabled={loadingId === entry.id}
                        onClick={() => { void prepareAudio(entry.id); }}>
                        {loadingId === entry.id ? <LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden="true" /> :
                          <Headphones className="mr-2 size-4" aria-hidden="true" />}
                        {loadingId === entry.id ? 'Laden…' : 'Luisteren'}
                      </Button>
                    )}
                  </div>
                  {active?.id === entry.id && (
                    <audio controls controlsList="nodownload" preload="auto" className="w-full max-w-md"
                      src={active.url} aria-label="Gespreksopname afspelen" onError={() => setError('Deze browser kan de opname niet afspelen.')} />
                  )}
                </li>
              ))}
            </ul>
          )}
          {list.kind === 'ready' && list.nextCursor && (
            <Button className="mt-4" type="button" variant="outline" disabled={loadingMore}
              onClick={() => { void more(); }}>
              {loadingMore ? 'Laden…' : 'Meer laden'}
            </Button>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
