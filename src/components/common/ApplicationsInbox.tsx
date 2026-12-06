import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface Application { id: string; name: string; email: string; phone: string; job: string; motivation: string; created: string }

export function ApplicationsInbox({ org }: { org: string }) {
  const [rows, setRows] = useState<Application[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    setRows([]);
    setError(false);
    return onSnapshot(query(collection(db, 'recruitment_candidates'), where('org_id', '==', org)), snap => {
      setRows(snap.docs.map(d => {
        const data = d.data();
        const field = (key: string) => typeof data[key] === 'string' ? data[key] : '';
        return { id: d.id, name: field('name'), email: field('email'), phone: field('phone'), job: field('job_title'), motivation: field('motivation'), created: field('created_at') };
      }).sort((a, b) => b.created.localeCompare(a.created)));
    }, () => setError(true));
  }, [org]);
  if (error) return <p role="status">Binnenkomende sollicitaties konden niet worden geladen.</p>;
  if (!rows.length) return null;
  return <section className="rounded-xl border p-4 space-y-3">
    <h2 className="font-semibold">Sollicitaties via de website ({rows.length})</h2>
    {rows.map(row => <details className="border-t py-2" key={row.id}>
      <summary className="cursor-pointer">{row.name} · {row.job || 'Open sollicitatie'}</summary>
      <p className="mt-2 break-words">{row.email} · {row.phone}</p><p>{row.motivation}</p>
      <small>Referentie {row.id}</small>
    </details>)}
  </section>;
}
