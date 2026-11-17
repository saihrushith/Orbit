import { useCallback, useEffect, useState } from 'react';
import { loadAts } from './atsClient';
import { fetchAdContacts, fetchMeta } from './adData';
import { addDays, todayInIst } from './leadAnalytics';

// What the performance reports read: the picked days, and the loaded Meta numbers, ATS rows and ad contacts.
// The Analytics portal calls these once and hands the result to every tab, so the days stay the same when you switch tabs and nothing loads twice.
export function useReportRange() {
  const today = todayInIst();
  const [from, setFrom] = useState(() => addDays(today, -6));
  const [to, setTo] = useState(today);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to && to <= today;
  return { today, from, to, setFrom, setTo, valid };
}

export function useReportData(enabled = true) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    setError('');
    try {
      const [insights, ats, adContacts] = await Promise.all([fetchMeta(), loadAts('ats'), fetchAdContacts()]);
      setData({ insights, ats: ats.rows || [], columns: ats.columns || null, adContacts });
    } catch (e) { setError(e?.message || 'Could not load the data.'); }
  }, []);
  useEffect(() => { if (enabled) reload(); }, [enabled, reload]);
  return { data, error, reload };
}
