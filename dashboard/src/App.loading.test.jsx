// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { fetchConversations, fetchMessages, loadRemoteAppSettings, subscribeToRealtimeUpdates } from './lib/dbClient';
import { refreshTeamUsers } from './lib/teamAuth';

const { admin, unsubscribe, currentMember, login } = vi.hoisted(() => ({
  admin: { id: 'admin', role: 'admin', status: 'approved' },
  unsubscribe: vi.fn(), currentMember: vi.fn(), login: vi.fn()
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
  getCurrentMember: currentMember,
  loginTeamMember: login,
  onAuthStateChange: () => () => {},
  refreshTeamUsers: vi.fn(async () => []),
  autoAssignConversations: conversations => conversations
}));
vi.mock('./lib/sheetsClient', async (importOriginal) => ({
  ...await importOriginal(),
  fetchAllGoogleSheetsCandidates: vi.fn(async () => ({}))
}));
vi.mock('./components/PortalGateway', () => ({
  default: ({ allowedPortals, onSelectPortal }) => <>{allowedPortals.map(id =>
    <button key={id} onClick={() => onSelectPortal(id)}>Open {id}</button>)}</>
}));
vi.mock('./components/CrmDashboard', () => ({ default: () => <p>CRM workspace</p> }));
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
    currentMember.mockResolvedValue(admin);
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

  it('shows a generic sign-in before the workspace picker and limits the picker to the signed-in account', async () => {
    currentMember.mockResolvedValue(null);
    await mount('/?portal=admin');
    expect(host.textContent).toContain('Sign in to Orbit AU');
    expect(host.textContent).not.toContain('Admin Command Center');
    expect(host.textContent).not.toContain('Open email');
    login.mockResolvedValue({ success: true, user: { name: 'Rahul', role: 'email_lead', status: 'approved' } });
    await act(async () => {
      const fields = [['input[type=email]', 'rahul@example.com'], ['input[type=password]', 'example-password']];
      for (const [selector, value] of fields) {
        const input = host.querySelector(selector);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await act(async () => host.querySelector('form').requestSubmit());
    expect(login).toHaveBeenCalledWith(expect.objectContaining({ portal: 'gateway' }));
    expect(host.textContent).toContain('Open email');
    expect(host.textContent).not.toContain('Open admin');
  });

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

  it('opens CRM from the signed-in home without starting Admin chat requests', async () => {
    await mount('/');
    await click('Open crm');
    expect(window.location.search).toBe('?portal=crm');
    expect(host.textContent).toContain('CRM workspace');
    expect(fetchConversations).not.toHaveBeenCalled();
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
