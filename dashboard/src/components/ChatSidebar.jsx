import React, { useState, useMemo, useEffect } from 'react';
import { 
  Search, 
  CheckCheck, 
  MoreVertical, 
  MessageSquarePlus, 
  RotateCw,
  Sun,
  AlertTriangle,
  SlidersHorizontal,
  ArrowUpDown,
  Calendar,
  X,
  PhoneCall,
  Briefcase,
  CloudDownload,
  LogOut
} from 'lucide-react';
import SavedFilters from './SavedFilters';
import { getCandidateTagline, formatPhoneNumber, formatTime, parseTimestamp, getConversationTimestamp, getConversationSortTime } from '../lib/formatters';

export default function ChatSidebar({
  conversations = [],
  activeConversationId,
  onSelectConversation,
  searchQuery,
  setSearchQuery,
  activeFilter,
  setActiveFilter,
  onRefresh,
  onOpenNewChat,
  onOpenSettings,
  onSyncPreviousChats,
  isSyncingSheets = false,
  onLogout,
  isMobile = false
}) {
  // Advanced Filter & Sort states
  const [sortBy, setSortBy] = useState('updated_desc'); // Default to recent activity / newest message
  const [sectorFilter, setSectorFilter] = useState('all');
  const [lineFilter, setLineFilter] = useState('all');
  const [atsFilter, setAtsFilter] = useState('all');
  const [dateRangeFilter, setDateRangeFilter] = useState('all');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  // Global keyboard shortcut: Press '/' to quickly focus candidate search input
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
        e.preventDefault();
        document.getElementById('chat-search-input')?.focus();
      }
      if (e.key === 'Escape' && document.activeElement.id === 'chat-search-input') {
        document.getElementById('chat-search-input')?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Count active extra filters
  const activeExtraFiltersCount = useMemo(() => {
    let count = 0;
    if (sectorFilter !== 'all') count++;
    if (lineFilter !== 'all') count++;
    if (atsFilter !== 'all') count++;
    if (dateRangeFilter !== 'all') count++;
    if (sortBy !== 'updated_desc') count++;
    return count;
  }, [sectorFilter, lineFilter, atsFilter, dateRangeFilter, sortBy]);

  const handleResetFilters = () => {
    setSectorFilter('all');
    setLineFilter('all');
    setAtsFilter('all');
    setDateRangeFilter('all');
    setSortBy('updated_desc');
    setActiveFilter('all');
    setSearchQuery('');
  };

  // Dynamic status category counts for filter tabs
  const statusCounts = useMemo(() => {
    let all = 0, unread = 0, hot = 0, warm = 0, cold = 0, handover = 0;
    (conversations || []).forEach(c => {
      all++;
      if (c.unread_count > 0) unread++;
      if (c.lead_status === 'hot') hot++;
      else if (c.lead_status === 'warm') warm++;
      else if (c.lead_status === 'cold') cold++;
      if (c.human_handover_required) handover++;
    });
    return { all, unread, hot, warm, cold, handover };
  }, [conversations]);

  // Comprehensive Filtering & Sorting Logic
  const filteredConversations = useMemo(() => {
    return conversations
      .filter(conv => {
        // 1. Text Search across name, phone, profession, position, sheet source, notes, and messages
        const query = (searchQuery || '').toLowerCase().trim();
        if (query) {
          const nameMatch = conv.name && conv.name.toLowerCase().includes(query);
          const phoneMatch = conv.phone && conv.phone.includes(query);
          const profMatch = conv.profession && conv.profession.toLowerCase().includes(query);
          const posMatch = conv.position && conv.position.toLowerCase().includes(query);
          const msgMatch = conv.last_message && conv.last_message.toLowerCase().includes(query);
          const emailMatch = conv.email && conv.email.toLowerCase().includes(query);
          const sheetMatch = conv.sheet_source && conv.sheet_source.toLowerCase().includes(query);
          const notesMatch = (conv.recruiter_notes || conv.new_comments || '').toLowerCase().includes(query);
          const countryMatch = (conv.current_country || conv.region || '').toLowerCase().includes(query);
          const atsMatch = conv.ats_status && conv.ats_status.toLowerCase().includes(query);

          if (!nameMatch && !phoneMatch && !profMatch && !posMatch && !msgMatch && !emailMatch && !sheetMatch && !notesMatch && !countryMatch && !atsMatch) {
            return false;
          }
        }

        // 2. Primary Status Chip
        if (activeFilter === 'unread' && !(conv.unread_count > 0)) return false;
        if (activeFilter === 'hot' && conv.lead_status !== 'hot') return false;
        if (activeFilter === 'warm' && conv.lead_status !== 'warm') return false;
        if (activeFilter === 'cold' && conv.lead_status !== 'cold') return false;
        if (activeFilter === 'handover' && !conv.human_handover_required) return false;

        // 3. Sector / Profession Filter
        if (sectorFilter !== 'all') {
          const tagline = getCandidateTagline(conv).toLowerCase();
          const pos = (conv.position || conv.profession || '').toLowerCase();
          const sheet = (conv.sheet_source || '').toLowerCase();
          
          if (sectorFilter === 'healthcare' && (
            tagline.includes('scania') || pos.includes('scania') ||
            tagline.includes('toyota') || pos.includes('toyota') ||
            tagline.includes('485') || 
            tagline.includes('189') || 
            tagline.includes('visitor') || 
            tagline.includes('holiday') || 
            tagline.includes('awaiting')
          )) return false;
          if (sectorFilter === 'scania' && !tagline.includes('scania') && !pos.includes('scania') && !sheet.includes('scania')) return false;
          if (sectorFilter === 'toyota' && !tagline.includes('toyota') && !pos.includes('toyota') && !sheet.includes('toyota')) return false;
          if (sectorFilter === 'holiday' && !tagline.includes('holiday') && !pos.includes('holiday')) return false;
          if (sectorFilter === '485' && !tagline.includes('485') && !pos.includes('485')) return false;
          if (sectorFilter === '189' && !tagline.includes('189') && !pos.includes('189')) return false;
          if (sectorFilter === 'visitor' && !tagline.includes('visitor') && !pos.includes('visitor')) return false;
          if (sectorFilter === 'unassigned' && !tagline.includes('awaiting')) return false;
        }

        // 4. WhatsApp Line Filter
        if (lineFilter !== 'all') {
          const convLine = String(conv.business_phone_number_id || '');
          if (convLine !== lineFilter) return false;
        }

        // 5. ATS Pipeline Stage Filter
        if (atsFilter !== 'all') {
          const stage = conv.ats_status || 'Sourced';
          if (stage.toLowerCase() !== atsFilter.toLowerCase()) return false;
        }

        // 6. Date Range Filter
        if (dateRangeFilter !== 'all') {
          const ts = getConversationTimestamp(conv);
          if (!ts) return false;
          const targetDate = new Date(ts);
          const now = new Date();
          const diffDays = (now - targetDate) / (1000 * 60 * 60 * 24);
          if (dateRangeFilter === 'today' && diffDays > 1) return false;
          if (dateRangeFilter === '7days' && diffDays > 7) return false;
          if (dateRangeFilter === '30days' && diffDays > 30) return false;
        }

        return true;
      })
      .sort((a, b) => {
        // 1. Activity / Recent Message (Newest First) - Default WhatsApp sorting
        if (sortBy === 'updated_desc') {
          const diff = getConversationSortTime(b) - getConversationSortTime(a);
          if (diff !== 0) return diff;
          const unreadDiff = (b.unread_count || 0) - (a.unread_count || 0);
          if (unreadDiff !== 0) return unreadDiff;
          return String(b.id || '').localeCompare(String(a.id || ''));
        }
        // 2. Date Created: Newest First
        if (sortBy === 'created_desc') {
          const dateA = parseTimestamp(a?.created_at) || getConversationSortTime(a);
          const dateB = parseTimestamp(b?.created_at) || getConversationSortTime(b);
          return dateB - dateA;
        }
        // 3. Date Created: Oldest First
        if (sortBy === 'created_asc') {
          const dateA = parseTimestamp(a?.created_at) || getConversationSortTime(a);
          const dateB = parseTimestamp(b?.created_at) || getConversationSortTime(b);
          return dateA - dateB;
        }
        // 4. Candidate Name (A-Z)
        if (sortBy === 'name_asc') {
          const nameA = (a?.name || a?.phone || '').toLowerCase();
          const nameB = (b?.name || b?.phone || '').toLowerCase();
          return nameA.localeCompare(nameB);
        }
        // 5. AI Lead Score: Highest First
        if (sortBy === 'score_desc') {
          const scoreA = typeof a?.lead_score === 'number' ? a.lead_score : 50;
          const scoreB = typeof b?.lead_score === 'number' ? b.lead_score : 50;
          if (scoreB !== scoreA) return scoreB - scoreA;
          return getConversationSortTime(b) - getConversationSortTime(a);
        }
        // 6. Message Count: Highest First
        if (sortBy === 'messages_desc') {
          const countA = typeof a?.candidate_msg_count === 'number' ? a.candidate_msg_count : 1;
          const countB = typeof b?.candidate_msg_count === 'number' ? b.candidate_msg_count : 1;
          if (countB !== countA) return countB - countA;
          return getConversationSortTime(b) - getConversationSortTime(a);
        }
        return 0;
      });
  }, [conversations, searchQuery, activeFilter, sectorFilter, lineFilter, atsFilter, dateRangeFilter, sortBy]);

  return (
    <div style={{
      width: isMobile ? '100vw' : '400px',
      height: isMobile ? 'calc(100vh - 56px)' : '100%',
      backgroundColor: 'var(--wa-sidebar-bg)',
      borderRight: isMobile ? 'none' : '1px solid var(--wa-border)',
      display: 'flex',
      flexDirection: 'column',
      flexShrink: 0
    }}>
      {/* Sidebar Header */}
      <div style={{
        height: '60px',
        padding: '0 16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: 'var(--wa-sidebar-bg)',
        borderBottom: '1px solid var(--wa-border)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <h1 style={{
            fontSize: '19px',
            fontWeight: 800,
            color: 'var(--wa-text-primary)',
            letterSpacing: '-0.3px',
            margin: 0
          }}>
            Chats
          </h1>
          <span style={{
            fontSize: '11px',
            backgroundColor: 'var(--wa-green-light)',
            color: 'var(--wa-green)',
            padding: '2px 8px',
            borderRadius: '12px',
            fontWeight: 700,
            border: '1px solid rgba(0, 168, 132, 0.2)'
          }}>
            {filteredConversations.length} / {conversations.length}
          </span>
        </div>

        {/* Header Action Cluster */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button 
            id="sidebar-sync-sheets-btn"
            title="Sync all previous chats from Google Sheets (300+ leads)"
            onClick={onSyncPreviousChats}
            disabled={isSyncingSheets}
            className="btn-icon"
            style={{
              color: isSyncingSheets ? 'var(--wa-green)' : 'var(--wa-icon-default)',
              backgroundColor: isSyncingSheets ? 'var(--wa-green-light)' : 'transparent',
              cursor: isSyncingSheets ? 'wait' : 'pointer'
            }}
          >
            <CloudDownload size={19} style={{ animation: isSyncingSheets ? 'spin 1s linear infinite' : 'none' }} />
          </button>

          <button 
            id="sidebar-refresh-btn"
            title="Refresh chats"
            onClick={onRefresh}
            className="btn-icon"
          >
            <RotateCw size={17} />
          </button>

          <button 
            id="sidebar-new-chat-btn"
            title="Add or search phone number"
            onClick={onOpenNewChat}
            className="btn-icon"
            style={{
              color: 'var(--wa-green)',
              backgroundColor: 'var(--wa-green-light)'
            }}
          >
            <MessageSquarePlus size={18} />
          </button>

          <button 
            id="sidebar-more-btn"
            title="Menu & settings"
            onClick={onOpenSettings}
            className="btn-icon"
          >
            <MoreVertical size={18} />
          </button>

          {onLogout && (
            <button
              id="sidebar-admin-logout-btn"
              title="Log Out of Admin Command Center"
              onClick={onLogout}
              className="btn-icon hover-scale"
              style={{
                color: '#ef4444',
                backgroundColor: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.25)'
              }}
            >
              <LogOut size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Integrated Search & Filter Controls */}
      <div style={{ padding: '8px 12px', backgroundColor: 'var(--wa-sidebar-bg)' }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          backgroundColor: 'var(--wa-header-bg)',
          borderRadius: '10px',
          padding: '6px 10px',
          gap: '8px',
          border: '1px solid var(--wa-border)'
        }}>
          <Search size={16} color="var(--wa-text-secondary)" style={{ flexShrink: 0 }} />
          <input
            id="chat-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search candidate, phone, sector..."
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              fontSize: '13px',
              color: 'var(--wa-text-primary)',
              outline: 'none'
            }}
          />
          {searchQuery ? (
            <button 
              onClick={() => setSearchQuery('')}
              style={{ fontSize: '13px', color: 'var(--wa-text-secondary)', padding: '2px 4px', cursor: 'pointer' }}
            >
              ✕
            </button>
          ) : (
            <span className="kbd-shortcut" title="Press / to search" style={{ cursor: 'pointer' }} onClick={() => document.getElementById('chat-search-input')?.focus()}>/</span>
          )}

          {/* Integrated Filter Drawer Button */}
          <button 
            id="sidebar-toggle-filters-btn"
            title="Toggle Detailed Filters & Sorting"
            onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
            style={{
              padding: '4px 8px',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '11px',
              fontWeight: 600,
              flexShrink: 0,
              color: showAdvancedFilters || activeExtraFiltersCount > 0 ? 'var(--wa-green)' : 'var(--wa-icon-default)',
              backgroundColor: showAdvancedFilters || activeExtraFiltersCount > 0 ? 'var(--wa-green-light)' : 'transparent',
              border: showAdvancedFilters || activeExtraFiltersCount > 0 ? '1px solid var(--wa-green)' : '1px solid rgba(134, 150, 160, 0.2)',
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
          >
            <SlidersHorizontal size={13} />
            <span>Filters{activeExtraFiltersCount > 0 ? ` (${activeExtraFiltersCount})` : ''}</span>
          </button>
        </div>
      </div>

      {/* Primary Filter Tabs Chips */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        padding: '4px 12px 8px 12px',
        overflowX: 'auto',
        borderBottom: showAdvancedFilters ? 'none' : '1px solid var(--wa-border)'
      }}>
        {[
          { id: 'all', label: 'All', count: statusCounts.all },
          { id: 'unread', label: 'Unread', count: statusCounts.unread },
          { id: 'hot', label: '🔥 Hot', count: statusCounts.hot },
          { id: 'warm', label: '☀️ Warm', count: statusCounts.warm },
          { id: 'cold', label: '❄️ Cold', count: statusCounts.cold },
          { id: 'handover', label: '⚠️ Handover', count: statusCounts.handover }
        ].map(filter => {
          const isActive = activeFilter === filter.id;
          return (
            <button
              key={filter.id}
              id={`filter-chip-${filter.id}`}
              onClick={() => setActiveFilter(filter.id)}
              className={`filter-chip ${isActive ? 'filter-chip-active' : ''}`}
            >
              <span>{filter.label}</span>
              <span style={{
                fontSize: '10.5px',
                padding: '1px 6px',
                borderRadius: '10px',
                backgroundColor: isActive ? 'var(--wa-green-light)' : 'rgba(148, 163, 184, 0.16)',
                color: isActive ? 'var(--wa-green)' : 'inherit',
                fontWeight: 700
              }}>
                {filter.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Expandable Advanced Filters & Sorting Panel */}
      {showAdvancedFilters && (
        <div style={{
          padding: '10px 14px',
          backgroundColor: 'var(--wa-header-bg)',
          borderTop: '1px solid var(--wa-border)',
          borderBottom: '1px solid var(--wa-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px'
        }}>
          {/* Row 1: Sort by & Date range */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 600, color: 'var(--wa-text-secondary)', marginBottom: '3px' }}>
                <ArrowUpDown size={12} /> Sort Order
              </label>
              <select
                id="sort-by-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                style={{
                  width: '100%',
                  padding: '5px 8px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--wa-sidebar-bg)',
                  border: '1px solid var(--wa-border)',
                  color: 'var(--wa-text-primary)',
                  fontSize: '12px',
                  outline: 'none',
                  cursor: 'pointer'
                }}
              >
                <option value="updated_desc">Activity: Recent Message (Newest)</option>
                <option value="score_desc">⚡ AI Lead Score (Highest First)</option>
                <option value="messages_desc">💬 Candidate Messages (Most Active)</option>
                <option value="created_desc">Date Created: Newest First</option>
                <option value="created_asc">Date Created: Oldest First</option>
                <option value="name_asc">Candidate Name (A-Z)</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 600, color: 'var(--wa-text-secondary)', marginBottom: '3px' }}>
                <Calendar size={12} /> Date Range
              </label>
              <select
                id="date-range-select"
                value={dateRangeFilter}
                onChange={(e) => setDateRangeFilter(e.target.value)}
                style={{
                  width: '100%',
                  padding: '5px 8px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--wa-sidebar-bg)',
                  border: '1px solid var(--wa-border)',
                  color: 'var(--wa-text-primary)',
                  fontSize: '12px',
                  outline: 'none',
                  cursor: 'pointer'
                }}
              >
                <option value="all">All Time</option>
                <option value="today">Today Only</option>
                <option value="7days">Last 7 Days</option>
                <option value="30days">Last 30 Days</option>
              </select>
            </div>
          </div>

          {/* Row 2: Sector & WhatsApp Line */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 600, color: 'var(--wa-text-secondary)', marginBottom: '3px' }}>
                <Briefcase size={12} /> Sector / Stream
              </label>
              <select
                id="sector-filter-select"
                value={sectorFilter}
                onChange={(e) => setSectorFilter(e.target.value)}
                style={{
                  width: '100%',
                  padding: '5px 8px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--wa-sidebar-bg)',
                  border: '1px solid var(--wa-border)',
                  color: 'var(--wa-text-primary)',
                  fontSize: '12px',
                  outline: 'none',
                  cursor: 'pointer'
                }}
              >
                <option value="all">All Sectors</option>
                <option value="healthcare">🏥 Healthcare</option>
                <option value="scania">🔧 Scania Heavy Vehicle</option>
                <option value="toyota">🚗 Toyota Heavy Vehicle (New)</option>
                <option value="holiday">🎒 Working Holiday Visa (New)</option>
                <option value="485">🎓 485 Graduate Visa</option>
                <option value="189">🎯 189 Skilled Visa</option>
                <option value="visitor">✈️ Visitor Visa</option>
                <option value="unassigned">❓ Awaiting Sector</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 600, color: 'var(--wa-text-secondary)', marginBottom: '3px' }}>
                <PhoneCall size={12} /> WhatsApp Line
              </label>
              <select
                id="line-filter-select"
                value={lineFilter}
                onChange={(e) => setLineFilter(e.target.value)}
                style={{
                  width: '100%',
                  padding: '5px 8px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--wa-sidebar-bg)',
                  border: '1px solid var(--wa-border)',
                  color: 'var(--wa-text-primary)',
                  fontSize: '12px',
                  outline: 'none',
                  cursor: 'pointer'
                }}
              >
                <option value="all">All Lines</option>
                <option value="1332437583293252">Branch 1: Recruitment (+61 420 746 737)</option>
                <option value="1326541553874195">Branch 2: Migration (+61 424 035 081)</option>
              </select>
            </div>
          </div>

          {/* Row 3: ATS Pipeline Status */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <div style={{ flex: 1 }}>
              <select
                id="ats-filter-select"
                value={atsFilter}
                onChange={(e) => setAtsFilter(e.target.value)}
                style={{
                  width: '100%',
                  padding: '5px 8px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--wa-sidebar-bg)',
                  border: '1px solid var(--wa-border)',
                  color: 'var(--wa-text-primary)',
                  fontSize: '12px',
                  outline: 'none',
                  cursor: 'pointer'
                }}
              >
                <option value="all">ATS Stage: All Stages</option>
                <option value="Sourced">ATS: Sourced</option>
                <option value="Contacted">ATS: Contacted</option>
                <option value="Screening">ATS: Screening</option>
                <option value="Technical Interview">ATS: Technical Interview</option>
                <option value="Ready for Submission">ATS: Ready for Submission</option>
                <option value="Submitted">ATS: Submitted</option>
                <option value="Offer">ATS: Offer</option>
                <option value="Rejected">ATS: Rejected</option>
                <option value="Follow-up Required">ATS: Follow-up Required</option>
              </select>
            </div>

            {activeExtraFiltersCount > 0 && (
              <button
                onClick={handleResetFilters}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '11px',
                  color: 'var(--wa-text-muted)',
                  border: 'none',
                  background: 'none',
                  cursor: 'pointer',
                  padding: '4px 6px',
                  borderRadius: '4px'
                }}
              >
                <X size={12} /> Reset ({activeExtraFiltersCount})
              </button>
            )}
            <SavedFilters scope="chats" canSave={activeExtraFiltersCount > 0 || activeFilter !== 'all' || Boolean(searchQuery)}
              value={{ sectorFilter, lineFilter, atsFilter, dateRangeFilter, sortBy, activeFilter, searchQuery: searchQuery || '' }}
              onApply={(v) => {
                setSectorFilter(v.sectorFilter || 'all'); setLineFilter(v.lineFilter || 'all'); setAtsFilter(v.atsFilter || 'all');
                setDateRangeFilter(v.dateRangeFilter || 'all'); setSortBy(v.sortBy || 'updated_desc'); setActiveFilter(v.activeFilter || 'all'); setSearchQuery(v.searchQuery || '');
              }} />
          </div>
        </div>
      )}

      {/* Conversations List */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column'
      }}>
        {filteredConversations.length === 0 ? (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '240px',
            color: 'var(--wa-text-secondary)',
            textAlign: 'center',
            padding: '20px'
          }}>
            <p style={{ fontSize: '14px', fontWeight: 600, marginBottom: '6px' }}>No chats found</p>
            <p style={{ fontSize: '12px', color: 'var(--wa-text-muted)', maxWidth: '240px', lineHeight: 1.4 }}>
              {conversations.length === 0 
                ? 'No previous chats loaded yet. Sync all historical candidate chats from Google Sheets below.'
                : 'Try searching with another term, clearing filters, or switching sort order.'}
            </p>
            <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
              {onSyncPreviousChats && (
                <button
                  id="empty-state-sync-btn"
                  onClick={onSyncPreviousChats}
                  disabled={isSyncingSheets}
                  style={{
                    padding: '7px 14px',
                    fontSize: '12px',
                    backgroundColor: 'var(--wa-green)',
                    color: '#ffffff',
                    borderRadius: '8px',
                    border: 'none',
                    cursor: isSyncingSheets ? 'wait' : 'pointer',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px'
                  }}
                >
                  <CloudDownload size={14} />
                  {isSyncingSheets ? 'Syncing 300+ leads...' : 'Sync Previous Chats'}
                </button>
              )}
              <button
                onClick={handleResetFilters}
                style={{
                  padding: '7px 12px',
                  fontSize: '12px',
                  backgroundColor: 'var(--wa-active-bg)',
                  color: 'var(--wa-green)',
                  borderRadius: '8px',
                  border: '1px solid var(--wa-green)',
                  cursor: 'pointer',
                  fontWeight: 600
                }}
              >
                Reset Filters
              </button>
            </div>
          </div>
        ) : (
          filteredConversations.map(conv => {
            const isSelected = activeConversationId === conv.id;
            const displayName = conv.name || formatPhoneNumber(conv.phone) || 'Unknown Lead';
            const specificTagline = getCandidateTagline(conv);
            const formattedPhone = formatPhoneNumber(conv.phone);
            const initials = conv.name 
              ? conv.name.split(' ').map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
              : '#';

            return (
              <div
                key={conv.id}
                id={`conversation-item-${conv.id}`}
                onClick={() => onSelectConversation(conv.id)}
                className={`conversation-card ${isSelected ? 'conversation-card-active' : ''}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '10px 14px',
                  gap: '12px',
                  cursor: 'pointer',
                  borderBottom: '1px solid var(--wa-border)',
                  borderLeft: isSelected ? '4px solid var(--wa-green)' : '4px solid transparent',
                  backgroundColor: isSelected ? 'var(--wa-active-bg)' : 'transparent',
                  transition: 'background-color 0.15s ease, border-left-color 0.15s ease'
                }}
              >
                {/* Contact Avatar */}
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  {conv.avatar ? (
                    <img 
                      src={conv.avatar} 
                      alt={displayName} 
                      style={{
                        width: '46px',
                        height: '46px',
                        borderRadius: '50%',
                        objectFit: 'cover'
                      }}
                    />
                  ) : (
                    <div style={{
                      width: '46px',
                      height: '46px',
                      borderRadius: '50%',
                      backgroundColor: conv.lead_status === 'hot' 
                        ? 'var(--lead-hot-bg)' 
                        : conv.lead_status === 'warm' 
                        ? 'var(--lead-warm-bg)' 
                        : 'var(--lead-cold-bg)',
                      color: conv.lead_status === 'hot' 
                        ? 'var(--lead-hot-text)' 
                        : conv.lead_status === 'warm' 
                        ? 'var(--lead-warm-text)' 
                        : 'var(--lead-cold-text)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: '15px',
                      border: '1px solid var(--wa-border)'
                    }}>
                      {initials}
                    </div>
                  )}

                  {/* Hot/Warm Indicator Dot */}
                  {conv.lead_status === 'hot' && (
                    <span 
                      title="Hot Lead • High Interest Candidate"
                      style={{
                        position: 'absolute',
                        bottom: '0px',
                        right: '0px',
                        width: '11px',
                        height: '11px',
                        backgroundColor: '#ef4444',
                        borderRadius: '50%',
                        border: '2px solid var(--wa-sidebar-bg)'
                      }} 
                    />
                  )}
                </div>

                {/* Info & Message Preview */}
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  {/* Row 1: Name & Timestamp */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{
                      fontSize: '14.5px',
                      fontWeight: 600,
                      color: 'var(--wa-text-primary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}>
                      {displayName}
                    </span>
                    <span style={{
                      fontSize: '11px',
                      color: (conv.unread_count || 0) > 0 ? 'var(--wa-green)' : 'var(--wa-text-muted)',
                      fontWeight: (conv.unread_count || 0) > 0 ? 600 : 400
                    }}>
                      {formatTime(getConversationSortTime(conv))}
                    </span>
                  </div>

                  {/* Row 2: Specific Tagline & Formatted Phone */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', color: 'var(--wa-text-secondary)' }}>
                    <span style={{
                      fontWeight: 500,
                      color: 'var(--wa-green)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      maxWidth: '180px'
                    }}>
                      {specificTagline}
                    </span>
                    {conv.name && conv.phone && (
                      <>
                        <span style={{ color: 'var(--wa-text-muted)' }}>•</span>
                        <span style={{ color: 'var(--wa-text-muted)', fontSize: '11px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {formattedPhone}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Row 3: Message preview snippet & Badges */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      fontSize: '12.5px',
                      color: 'var(--wa-text-secondary)'
                    }}>
                      {conv.last_message ? (
                        <>
                          <CheckCheck size={13} color="var(--wa-blue-ticks)" style={{ flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {conv.last_message}
                          </span>
                        </>
                      ) : (
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--wa-text-muted)', fontStyle: 'italic', fontSize: '12px' }}>
                          No messages yet
                        </span>
                      )}
                    </div>

                    {/* Unread badge & Lead pills */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                      {conv.screening_date && (
                        <span
                          title={`Screening scheduled: ${conv.screening_date}`}
                          style={{
                            fontSize: '9px',
                            backgroundColor: 'rgba(16, 185, 129, 0.15)',
                            color: '#059669',
                            padding: '1px 4px',
                            borderRadius: '4px',
                            fontWeight: 700,
                            whiteSpace: 'nowrap'
                          }}
                        >
                          📅 Call
                        </span>
                      )}

                      {conv.human_handover_required && (
                        <span 
                          title="Human Handover Needed"
                          style={{
                            fontSize: '9.5px',
                            backgroundColor: 'rgba(239, 68, 68, 0.15)',
                            color: '#dc2626',
                            padding: '1px 5px',
                            borderRadius: '4px',
                            fontWeight: 700
                          }}
                        >
                          HANDOVER
                        </span>
                      )}

                      {conv.ats_status && conv.ats_status !== 'Sourced' && (
                        <span
                          title={`ATS Pipeline: ${conv.ats_status}`}
                          style={{
                            fontSize: '9.5px',
                            backgroundColor: 'var(--wa-active-bg)',
                            color: 'var(--wa-green)',
                            padding: '1px 5px',
                            borderRadius: '4px',
                            fontWeight: 600,
                            maxWidth: '75px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {conv.ats_status}
                        </span>
                      )}

                      {conv.lead_status && (
                        <span 
                          title={`${conv.lead_reason ? `${conv.lead_reason} • ` : ''}Lead Status: ${conv.lead_status.toUpperCase()} (${conv.is_manual_status ? 'Recruiter Assigned (Locked)' : `AI Score: ${conv.lead_score || 50}/100 • ${conv.candidate_msg_count ?? 1} msgs`})`}
                          style={{
                            fontSize: '9.5px',
                            textTransform: 'uppercase',
                            fontWeight: 700,
                            padding: '1px 5px',
                            borderRadius: '4px',
                            backgroundColor: conv.lead_status === 'hot' 
                              ? 'var(--lead-hot-bg)' 
                              : conv.lead_status === 'warm' 
                              ? 'var(--lead-warm-bg)' 
                              : 'var(--lead-cold-bg)',
                            color: conv.lead_status === 'hot' 
                              ? 'var(--lead-hot-text)' 
                              : conv.lead_status === 'warm' 
                              ? 'var(--lead-warm-text)' 
                              : 'var(--lead-cold-text)',
                            border: `1px solid ${
                              conv.lead_status === 'hot' 
                                ? 'var(--lead-hot-border)' 
                                : conv.lead_status === 'warm' 
                                ? 'var(--lead-warm-border)' 
                                : 'var(--lead-cold-border)'
                            }`,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px'
                          }}
                        >
                          <span>{conv.lead_status === 'hot' ? '🔥' : conv.lead_status === 'warm' ? '☀️' : '❄️'} {conv.lead_status}</span>
                          {conv.is_manual_status ? (
                            <span style={{ fontSize: '9px', opacity: 0.9 }}>🔒</span>
                          ) : conv.candidate_msg_count !== undefined && conv.candidate_msg_count !== null ? (
                            <span style={{ opacity: 0.85, fontSize: '9px' }}>({conv.candidate_msg_count})</span>
                          ) : null}
                        </span>
                      )}

                      {(conv.unread_count || 0) > 0 && (
                        <span style={{
                          backgroundColor: 'var(--wa-green)',
                          color: '#ffffff',
                          fontSize: '11px',
                          fontWeight: 700,
                          minWidth: '18px',
                          height: '18px',
                          borderRadius: '9px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '0 4px'
                        }}>
                          {conv.unread_count}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
