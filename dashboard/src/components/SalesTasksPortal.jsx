import React from 'react';
import { ArrowLeft, LogOut } from 'lucide-react';
import TasksBoard from './TasksBoard';

// The Sales team portal: the daily tasks of Vivek, Deeksha and Harry (an admin sees all three and the numbers).
const bar = { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderBottom: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-header-bg)', flexShrink: 0 };
const button = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px', borderRadius: 8, border: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-sidebar-bg)', color: 'var(--wa-text-primary)', fontSize: '12.5px', cursor: 'pointer' };

export default function SalesTasksPortal({ member, onSwitchPortal, onLogout }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100vh', backgroundColor: 'var(--wa-app-bg)' }}>
      <div style={bar}>
        <button type="button" style={button} onClick={onSwitchPortal} title="Back to portals"><ArrowLeft size={14} />Portals</button>
        <strong style={{ fontSize: '14px' }}>Sales team</strong>
        <span style={{ marginLeft: 'auto', fontSize: '12.5px', color: 'var(--wa-text-secondary)' }}>{member?.name}</span>
        <button type="button" style={button} onClick={onLogout} aria-label="Sign out" title="Sign out"><LogOut size={14} />Sign out</button>
      </div>
      <TasksBoard member={member} />
    </div>
  );
}
