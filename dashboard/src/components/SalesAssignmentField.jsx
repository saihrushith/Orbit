import { useId, useState } from 'react';
import { leadStatusRequest } from '../lib/leadStatusClient';
import { ASSIGN_TO } from '../lib/taskRules';
import './salesAssignmentField.css';

export default function SalesAssignmentField({ rowId, conversationId, owner, disabled, onAssigned, onBusyChange, request = leadStatusRequest }) {
  const id = useId();
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const assign = async () => {
    setError('');
    setFeedback('');
    setBusy(true);
    onBusyChange?.(true);
    try {
      const target = rowId === undefined ? { conversationId } : { rowId };
      const { task, already } = await request('assign', { ...target, to });
      onAssigned(task);
      setTo('');
      setFeedback(already ? `Already assigned to ${task.owner} in Sales.` : `Assigned to ${task.owner} in Sales.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  return <div className="sales-assignment-field">
    <label htmlFor={id}>Assign to</label>
    <div className="sales-assignment-controls">
      <select id={id} value={to} disabled={busy || disabled} onChange={event => {
        setTo(event.target.value);
        setError('');
        setFeedback('');
      }}>
        <option value="">{owner ? `Sales owner: ${owner}` : 'Select a Sales team member'}</option>
        {ASSIGN_TO.map(person => <option key={person}>{person}</option>)}
      </select>
      <button type="button" disabled={!to || busy || disabled} onClick={assign}>{busy ? 'Assigning…' : 'Assign'}</button>
    </div>
    {error && <small role="alert">{error}</small>}
    {feedback && <small role="status">{feedback}</small>}
  </div>;
}
