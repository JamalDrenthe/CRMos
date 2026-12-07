import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

const services = {
  auto_call: 'Automatisch bellen',
  recording: 'On-demand call recording',
  sms: 'SMS',
  video: 'Video calls',
  voicemail: 'Voicemail',
};
type Service = keyof typeof services;
type Status = 'pending' | 'active' | 'rejected';
interface Request { uid: string; email: string; service: Service; status: Status }
const labels = { pending: 'In beoordeling', active: 'Actief', rejected: 'Afgewezen' };
const requests = collection(db, 'account_addons');

export function AccountAddons({ uid, email, admin }: { uid: string; email: string; admin: boolean }) {
  const [rows, setRows] = useState<Request[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    setReady(false);
    setError(false);
    setRows([]);
    return onSnapshot(admin ? requests : query(requests, where('uid', '==', uid)), snapshot => {
      setRows(snapshot.docs.map(d => d.data() as Request));
      setReady(true);
    }, () => setError(true));
  }, [uid, admin, retry]);

  const own = rows.filter(r => r.uid === uid);
  async function save(service: Service, status: Status, owner = uid) {
    setBusy(true);
    try {
      const ref = doc(requests, owner + '_' + service);
      if (status === 'pending') {
        await setDoc(ref, { uid, email, service, status, updated_at: serverTimestamp() });
      } else {
        await updateDoc(ref, { status, updated_at: serverTimestamp() });
      }
      toast.success(status === 'pending' ? 'Aanvraag ingediend' : 'Aanvraag beoordeeld');
    } catch { toast.error('De wijziging is niet opgeslagen. Controleer je verbinding en toegangsrechten.'); }
    finally { setBusy(false); }
  }

  return <section className="space-y-4 rounded-xl border p-4 sm:p-6">
    <h2 className="text-xl font-semibold">Add-ons voor mijn account</h2>
    <p>Vraag een dienst aan. Een CRMos-beheerder beoordeelt de aanvraag.</p>
    {error ? <p role="alert">Aanvragen laden mislukt. <button className="underline" onClick={() => setRetry(retry + 1)}>Opnieuw proberen</button></p> : !ready ? <p role="status">Aanvragen laden…</p> : <>
      {(Object.keys(services) as Service[]).map(service => {
        const status = own.find(r => r.service === service)?.status;
        const needsCalling = service === 'recording' && !own.some(r => r.service === 'auto_call' && r.status === 'active');
        return <div key={service} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
          <div><h3 className="font-medium">{services[service]}</h3><p className="text-sm text-muted-foreground">{status ? labels[status] : 'Niet aangevraagd'}</p>
          {needsCalling && <p className="text-sm">Activeer eerst automatisch bellen.</p>}</div>
          {(!status || status === 'rejected') && <Button disabled={busy || needsCalling} onClick={() => save(service, 'pending')}>{status ? 'Opnieuw aanvragen' : 'Aanvragen'}</Button>}
        </div>;
      })}
      {admin && <div className="space-y-3 border-t pt-4"><h3 className="font-semibold">Openstaande aanvragen beoordelen</h3>
        {!rows.some(r => r.status === 'pending') && <p>Geen openstaande aanvragen.</p>}
        {rows.filter(r => r.status === 'pending').map(r => <div key={r.uid + r.service} className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 break-all">{r.email} · {services[r.service]}</span>
          <Button disabled={busy} onClick={() => save(r.service, 'active', r.uid)}>Goedkeuren</Button>
          <Button variant="outline" disabled={busy} onClick={() => save(r.service, 'rejected', r.uid)}>Afwijzen</Button>
        </div>)}</div>}
    </>}
  </section>;
}
