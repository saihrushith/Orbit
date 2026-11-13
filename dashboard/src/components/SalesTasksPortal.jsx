import React from 'react';
import TasksBoard from './TasksBoard';

// The Sales team portal: the daily tasks of Vivek, Deeksha and Harry (an admin sees all three and the numbers).
// The board brings its own sidebar (queues, people, Portals, Sign out), so this only gives it the full window.
export default function SalesTasksPortal({ member, onSwitchPortal, onLogout }) {
  return (
    <div style={{ width: '100%', height: '100vh', display: 'flex', minHeight: 0 }}>
      <TasksBoard member={member} onSwitchPortal={onSwitchPortal} onLogout={onLogout} />
    </div>
  );
}
