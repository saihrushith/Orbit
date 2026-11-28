// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { fetchConversations, fetchMessages, loadRemoteAppSettings, subscribeToRealtimeUpdates } from './lib/dbClient';
import { refreshTeamUsers } from './lib/teamAuth';

const { admin, unsubscribe } = vi.hoisted(() => ({
  admin: { id: 'admin', role: 'admin', status: 'approved' },
  unsubscribe: vi.fn()
}));

vi.mock('./lib/dbClient', async (importOriginal) => ({
  ...await importOriginal(),
  fetchConversations: vi.fn(async () => [{ id: 'recent', name: 'Recent chat' }]),
  fetchMessages: vi.fn(async () => []),
  loadRemoteAppSettings: vi.fn(),
  markConversationAsRead: vi.fn(),
  subscribeToRealtimeUpdates: vi.fn(() => unsubscribe)
}));
vi.mock('./lib/teamAuth', async (importOriginal) => ({
  ...await importOriginal(),
  getCachedMember: () => admin,
  getCurrentMember: async () => admin,
  onAuthStateChange: () => () => {},
  refreshTeamUsers: vi.fn(async () => []),
  autoAssignConversations: conversations => conversations
}));
vi.mock('./lib/sheetsClient', async (importOriginal) => ({
  ...await importOriginal(),
  fetchAllGoogleSheetsCandidates: vi.fn(async () => ({}))
}));
vi.mock('./components/PortalGateway', () => ({
  default: ({ onSelectPortal }) => <button onClick={() => onSelectPortal('admin')}>Open admin</button>
}));
vi.mock('./components/AtsSheetWorkspace', () => ({ default: () => <p>ATS workspace</p> }));
vi.mock('./components/ChatSidebar', () => ({ default: () => <p>Chat sidebar</p> }));
vi.mock('./components/ChatView', () => ({ default: () => null }));
vi.mock('./components/LeadDetailsDrawer', () => ({ default: () => null }));
vi.mock('./components/NavigationRail', () => ({
  default: ({ onSwitchPortal }) => <button onClick={onSwitchPortal}>Return to gateway</button>
}));

describe('portal loading', () => {
  let host;
  let root;
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    localStorage.clear();
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  const mount = async (path) => {
    window.history.replaceState({}, '', path);
    await act(async () => root.render(<App />));
  };
  const click = async (title) => {
    const button = [...host.querySelectorAll('button')].find(element => element.textContent === title);
    await act(async () => button.click());
  };

  it('keeps chat and settings requests out of the ATS portal, including with a remembered chat', async () => {
    localStorage.setItem('orbit_active_conv_id', 'recent');
    await mount('/?portal=ats');
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    expect(fetchConversations).not.toHaveBeenCalled();
    expect(fetchMessages).not.toHaveBeenCalled();
    expect(loadRemoteAppSettings).not.toHaveBeenCalled();
    expect(refreshTeamUsers).not.toHaveBeenCalled();
    expect(subscribeToRealtimeUpdates).not.toHaveBeenCalled();
  });

  it('starts chat work on entering admin and stops polling on exit', async () => {
    await mount('/');
    expect(fetchConversations).not.toHaveBeenCalled();
    await click('Open admin');
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    expect(fetchConversations).toHaveBeenCalledTimes(1);
    expect(subscribeToRealtimeUpdates).toHaveBeenCalledTimes(1);
    expect(refreshTeamUsers).toHaveBeenCalledTimes(1);
    const signal = fetchConversations.mock.calls[0][1];
    expect(signal.aborted).toBe(false);
    await click('Return to gateway');
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(signal.aborted).toBe(true);
  });
});
