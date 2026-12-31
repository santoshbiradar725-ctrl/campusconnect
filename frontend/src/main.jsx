import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const configuredApi = String(import.meta.env.VITE_API_URL || '').trim();
const API = (configuredApi || (import.meta.env.DEV ? 'http://localhost:5000' : '')).replace(/\/$/, '');
const API_TIMEOUT_MS = import.meta.env.PROD ? 60000 : 15000;
const apiBase = () => {
  if (!API) throw new Error('VITE_API_URL is missing. Add your HTTPS Render service URL to the Vercel project environment variables and redeploy.');
  let parsed;
  try { parsed = new URL(API); }
  catch { throw new Error('VITE_API_URL must be a complete backend URL, including https://.'); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  if (import.meta.env.PROD && parsed.protocol !== 'https:' && !loopback) {
    throw new Error('Production API URLs must use HTTPS. Update VITE_API_URL in Vercel and redeploy.');
  }
  return API;
};
const request = async (path, options = {}) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const response = await fetch(`${apiBase()}${path}`, {
      ...options,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || body.message || `Request failed (${response.status})`);
    return body;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('The API timed out. Check that Flask is running and can reach Supabase.');
    if (error instanceof TypeError && /fetch/i.test(error.message)) {
      throw new Error(`Cannot reach the Flask API at ${API}. Start the backend from its folder with python app.py, then check VITE_API_URL in frontend/.env.`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};
const uploadEventImage = async (eventId, file) => {
  const body = new FormData();
  body.append('image', file);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const response = await fetch(`${apiBase()}/events/${encodeURIComponent(eventId)}/image`, { method: 'POST', body, signal: controller.signal });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `Image upload failed (${response.status})`);
    return result;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('The image upload timed out. Check the Render service and try again.');
    if (error instanceof TypeError && /fetch/i.test(error.message)) throw new Error(`Cannot reach the Flask API at ${API}. Check VITE_API_URL and the Render service.`);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

const uploadProfileImage = async (profileId, file) => {
  const body = new FormData();
  body.append('image', file);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const response = await fetch(`${apiBase()}/users/workspace-profile/${encodeURIComponent(profileId)}/avatar`, { method: 'POST', body, signal: controller.signal });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `Profile picture upload failed (${response.status})`);
    return result;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('The profile picture upload timed out. Check the Render service and try again.');
    if (error instanceof TypeError && /fetch/i.test(error.message)) throw new Error(`Cannot reach the Flask API at ${API}. Check VITE_API_URL and the Render service.`);
    throw error;
  } finally { clearTimeout(timeout); }
};

const eventCount = (event, registrations) => registrations.filter(row => String(row.event_id) === String(event.id)).length;
const eventCategory = event => {
  if (event.category) return String(event.category);
  const text = `${event.title || ''} ${event.description || ''}`.toLowerCase();
  if (/hackathon|coding|programming|developer|software/.test(text)) return 'Coding';
  if (/artificial intelligence|\bai\b|machine learning|robot/.test(text)) return 'AI & technology';
  if (/sport|football|basketball|cricket|athletic/.test(text)) return 'Sports';
  if (/music|concert|band|dance|cultural|culture|festival/.test(text)) return 'Culture & music';
  if (/seminar|lecture|conference|talk|panel/.test(text)) return 'Seminar';
  if (/exhibition|showcase|project|demo day/.test(text)) return 'Exhibition';
  return 'Campus event';
};
const eventFallbackImage = event => {
  const text = `${event.category || ''} ${event.title || ''} ${event.description || ''}`.toLowerCase();
  const photo = /sport|football|basketball|cricket|athletic/.test(text) ? 'photo-1461896836934-ffe607ba8211'
    : /music|concert|band|dance|cultural|culture|festival/.test(text) ? 'photo-1501386761578-eac5c94b800a'
      : /artificial intelligence|\bai\b|machine learning|robot/.test(text) ? 'photo-1677442136019-21780ecad995'
        : /hackathon|coding|programming|developer|software/.test(text) ? 'photo-1531482615713-2afd69097998'
          : /seminar|lecture|conference|talk|panel/.test(text) ? 'photo-1540575467063-178a50c2df87'
            : /exhibition|showcase|project|demo day/.test(text) ? 'photo-1531058020387-3be344556be6'
              : 'photo-1523580494863-6f3031224c94';
  return `https://images.unsplash.com/${photo}?auto=format&fit=crop&w=1100&q=82`;
};
const eventStatus = (event, count) => {
  if (String(event.status || 'open').toLowerCase() !== 'open') return 'closed';
  const hasCapacity = event.capacity !== null && event.capacity !== undefined && event.capacity !== '';
  return hasCapacity && count >= Number(event.capacity) ? 'full' : 'open';
};
const formatDate = value => value ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Date not set';
const initials = value => (value || 'CC').split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join('');
const roleName = role => ({ student: 'Student', organizer: 'Organizer', admin: 'Admin' })[role] || 'Student';
const roleOptions = [
  { id: 'student', label: 'Student', icon: '♙', detail: 'Discover campus events' },
  { id: 'organizer', label: 'Organizer', icon: '▤', detail: 'Manage your events' },
  { id: 'admin', label: 'Admin', icon: '◇', detail: 'Review campus activity' },
];
const createProfileId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const readStoredProfile = role => {
  try { return JSON.parse(localStorage.getItem(`campusconnect.workspace.${role}`) || 'null'); }
  catch { return null; }
};
const readStoredProfileId = role => {
  const value = localStorage.getItem(`campusconnect.workspace.${role}`);
  if (!value) return '';
  try {
    const parsed = JSON.parse(value);
    return typeof parsed === 'string' ? parsed : parsed?.id || '';
  } catch {
    return value;
  }
};

function App() {
  const [role, setRole] = useState(() => localStorage.getItem('campusconnect.role') || 'student');
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem('campusconnect.theme') || 'light');
  const [profiles, setProfiles] = useState(() => ({ student: readStoredProfile('student'), organizer: readStoredProfile('organizer') }));
  const provisioningRoles = useRef(new Set());
  const roleMenuRef = useRef(null);
  const roleTriggerRef = useRef(null);
  const [view, setView] = useState('overview');
  const [users, setUsers] = useState([]);
  const [events, setEvents] = useState([]);
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All events');
  const [dateFilter, setDateFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState('date');
  const [modalEvent, setModalEvent] = useState(null);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [detailsEvent, setDetailsEvent] = useState(null);
  const categories = [...new Set(events.map(eventCategory).filter(category => category !== 'Campus event'))].sort();

  const refresh = useCallback(async initial => {
    if (initial) setLoading(true);
    const results = await Promise.allSettled([request('/users'), request('/events'), request('/registrations')]);
    const [userResult, eventResult, registrationResult] = results;
    if (userResult.status === 'fulfilled' && Array.isArray(userResult.value)) setUsers(userResult.value);
    if (eventResult.status === 'fulfilled' && Array.isArray(eventResult.value)) setEvents(eventResult.value);
    if (registrationResult.status === 'fulfilled' && Array.isArray(registrationResult.value)) setRegistrations(registrationResult.value);
    const failed = results.find(result => result.status === 'rejected');
    if (failed) setError(failed.reason?.message || 'Could not load application data.');
    else setError(current => /^(Cannot reach the Flask API|The API timed out|Flask could not connect to Supabase)/.test(current) ? '' : current);
    setLoading(false);
    return !failed;
  }, []);

  useEffect(() => {
    refresh(true);
    const interval = setInterval(() => refresh(false), 8000);
    return () => clearInterval(interval);
  }, [refresh]);

  useEffect(() => { localStorage.setItem('campusconnect.role', role); }, [role]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('campusconnect.theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!roleMenuOpen) return undefined;
    const closeOnOutsidePointer = event => {
      if (!roleMenuRef.current?.contains(event.target)) setRoleMenuOpen(false);
    };
    const closeOnEscape = event => {
      if (event.key === 'Escape') {
        setRoleMenuOpen(false);
        roleTriggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [roleMenuOpen]);

  const studentId = profiles.student?.id || readStoredProfileId('student');
  const organizerId = profiles.organizer?.id || readStoredProfileId('organizer');

  useEffect(() => {
    if (loading || (role !== 'student' && role !== 'organizer') || profiles[role]) return;
    if (provisioningRoles.current.has(role)) return;
    provisioningRoles.current.add(role);
    const storageKey = `campusconnect.workspace.${role}`;
    const profileId = readStoredProfileId(role) || createProfileId();
    localStorage.setItem(storageKey, profileId);
    request('/users/workspace-profile', { method: 'POST', body: JSON.stringify({ profile_id: profileId, role }) })
      .then(profile => {
        localStorage.setItem(storageKey, JSON.stringify(profile));
        setProfiles(current => ({ ...current, [role]: profile }));
        setUsers(current => [...current.filter(user => String(user.id) !== String(profile.id)), profile]);
      })
      .catch(profileError => setError(profileError.message))
      .finally(() => {
        provisioningRoles.current.delete(role);
      });
  }, [loading, role, profiles]);
  const isStudent = role === 'student';
  const isAdmin = role === 'admin';
  const isManager = !isStudent;
  const myEvents = isAdmin ? events : events.filter(event => String(event.organizer_id) === String(organizerId));
  const myRegistrations = studentId ? registrations.filter(row => String(row.user_id) === String(studentId)) : [];
  const visibleEvents = (isStudent ? events : myEvents).filter(event => {
    const text = `${event.title || ''} ${event.description || ''} ${event.location || ''} ${event.category || ''}`.toLowerCase();
    const matchesQuery = text.includes(query.toLowerCase());
    const status = eventStatus(event, eventCount(event, registrations));
    const eventDay = event.event_date ? new Date(`${String(event.event_date).slice(0, 10)}T12:00:00`) : null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const isUpcoming = !eventDay || eventDay >= today;
    return matchesQuery
      && (filter === 'All events' || status === filter.toLowerCase())
      && (categoryFilter === 'all' || eventCategory(event) === categoryFilter)
      && (dateFilter === 'all' || (dateFilter === 'upcoming' ? isUpcoming : !isUpcoming));
  }).sort((a, b) => {
    if (sortBy === 'newest') return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    const aDate = a.event_date ? String(a.event_date).slice(0, 10) : '9999-12-31';
    const bDate = b.event_date ? String(b.event_date).slice(0, 10) : '9999-12-31';
    return aDate.localeCompare(bDate) || String(a.title || '').localeCompare(String(b.title || ''));
  });
  const totalRegistered = isStudent
    ? myRegistrations.length
    : registrations.filter(row => myEvents.some(event => String(event.id) === String(row.event_id))).length;
  const availableEvents = events.filter(event => {
    const count = eventCount(event, registrations);
    const hasCapacity = event.capacity !== null && event.capacity !== undefined && event.capacity !== '';
    return String(event.status || 'open').toLowerCase() === 'open'
      && (!hasCapacity || count < Number(event.capacity));
  }).length;
  const openEventCount = myEvents.filter(event => String(event.status || 'open').toLowerCase() === 'open').length;
  const closedEventCount = myEvents.length - openEventCount;
  const studentCount = users.filter(user => String(user.role || '').trim().toLowerCase() === 'student').length;

  const runAction = async (key, action, successMessage) => {
    setBusy(key);
    setError('');
    setNotice('');
    try {
      await action();
      await refresh(false);
      if (successMessage) setNotice(successMessage);
      return true;
    } catch (actionError) {
      setError(actionError.message);
      return false;
    } finally {
      setBusy('');
    }
  };

  const register = event => {
    if (!event?.id) { setError('This event has no database ID. Refresh the event list and try again.'); return; }
    const activeStudentId = studentId || createProfileId();
    localStorage.setItem('campusconnect.workspace.student', activeStudentId);
    runAction(`register-${event.id}`, async () => {
      const profile = await request('/users/workspace-profile', {
        method: 'POST',
        body: JSON.stringify({ profile_id: activeStudentId, role: 'student' }),
      });
      localStorage.setItem('campusconnect.workspace.student', JSON.stringify(profile));
      setProfiles(current => ({ ...current, student: profile }));
      setUsers(current => [...current.filter(user => String(user.id) !== String(profile.id)), profile]);
      await request('/registrations', {
        method: 'POST', body: JSON.stringify({ user_id: profile.id, event_id: event.id }),
      });
    }, 'Registration complete.');
  };

  const cancelRegistration = event => {
    if (!studentId) {
      setError('Your student profile is not ready yet. Refresh the page and try again.');
      return;
    }
    runAction(`cancel-${event.id}`, async () => {
      await request(`/registrations?user_id=${encodeURIComponent(studentId)}&event_id=${encodeURIComponent(event.id)}`, {
        method: 'DELETE',
      });
      setRegistrations(current => current.filter(row =>
        !(String(row.user_id) === String(studentId) && String(row.event_id) === String(event.id))
      ));
    }, 'Registration cancelled successfully.');
  };

  const saveEvent = async (values, media = {}) => {
    const activeOrganizerId = organizerId || createProfileId();
    if (!localStorage.getItem('campusconnect.workspace.organizer')) {
      localStorage.setItem('campusconnect.workspace.organizer', activeOrganizerId);
    }
    if (!activeOrganizerId) {
      setError('Could not create the organizer workspace profile.');
      return;
    }
    const payload = {
      title: values.title.trim(),
      description: values.description.trim(),
      event_date: values.event_date || null,
      event_time: values.event_time || null,
      location: values.location.trim(),
      category: values.category || null,
      capacity: Number(values.capacity),
      status: values.status || 'open',
    };
    const saved = await runAction('save-event', async () => {
      const result = modalEvent
        ? await request(`/events/${modalEvent.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : await request('/events', { method: 'POST', body: JSON.stringify({ ...payload, organizer_id: activeOrganizerId }) });
      const savedEvent = Array.isArray(result.event) ? result.event[0] : result.event;
      const eventId = modalEvent?.id || savedEvent?.id;
      if (!eventId) throw new Error('The event was saved, but its database ID was not returned. Refresh and check the event list.');
      if (!modalEvent && savedEvent) setModalEvent(savedEvent);
      if (media.imageFile) await uploadEventImage(eventId, media.imageFile);
      else if (media.removeImage) await request(`/events/${eventId}/image`, { method: 'DELETE' });
    },
    modalEvent ? 'Event updated.' : 'Event created.');
    if (saved) { setEventModalOpen(false); setModalEvent(null); }
  };

  const deleteEvent = event => {
    if (!window.confirm(`Delete “${event.title}” and its registrations?`)) return;
    runAction(`delete-${event.id}`, () => request(`/events/${event.id}`, { method: 'DELETE' }), 'Event deleted.');
  };

  const toggleStatus = event => runAction(`status-${event.id}`, () => request(`/events/${event.id}`, {
    method: 'PUT', body: JSON.stringify({ status: String(event.status || 'open').toLowerCase() === 'closed' ? 'open' : 'closed' }),
  }), 'Event status updated.');

  const navItems = isStudent
    ? [['overview', '⌂', 'Discover'], ['registrations', '▣', 'My registrations'], ['calendar', '▦', 'Calendar'], ['profile', '♙', 'Profile']]
    : [['overview', '⌂', 'Overview'], ['events', '▦', 'Events'], ['calendar', '▦', 'Calendar'], ['analytics', '◔', 'Analytics'], ...(isAdmin ? [['registrations', '✓', 'Registrations']] : [])];
  const heading = view === 'registrations' ? (isStudent ? 'My registrations' : 'All registrations')
    : view === 'calendar' ? 'Event calendar'
      : view === 'profile' ? 'Student profile'
      : view === 'analytics' ? 'Event analytics'
      : view === 'events' ? (isAdmin ? 'Manage all events' : 'Event management')
      : isStudent ? 'Discover campus events' : isAdmin ? 'Admin dashboard' : 'Organizer dashboard';

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#" onClick={event => { event.preventDefault(); setView('overview'); }}><span className="brand-mark">C</span><span>Campus<span className="brand-light">Connect</span></span></a>
      <div className="side-caption">WORKSPACE</div>
      <nav>{navItems.map(([id, icon, label]) => <button key={id} className={`nav-item ${view === id ? 'active' : ''}`} onClick={() => setView(id)}><span className="nav-icon">{icon}</span>{label}{id === 'registrations' && isStudent && myRegistrations.length > 0 && <span className="nav-count">{myRegistrations.length}</span>}</button>)}</nav>
      {isManager && <><div className="side-caption side-spaced">MANAGE</div><button className={`nav-item ${view === 'events' ? 'active' : ''}`} onClick={() => setView('events')}><span className="nav-icon">▤</span>{isAdmin ? 'All events' : 'Manage events'}</button></>}
      <div className="sidebar-bottom"><div className="help-card"><span className="help-icon">✦</span><b>Campus, connected.</b><span>Find your next great experience.</span></div><div className="side-foot">CAMPUSCONNECT <span>·</span> {new Date().getFullYear()}</div></div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div className="crumb"><span>CampusConnect</span><i>/</i><b>{navItems.find(item => item[0] === view)?.[2] || heading}</b></div><div className="top-actions"><span className="live"><i/> Live updates</span><button className="icon-btn theme-toggle" type="button" title={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={() => setTheme(current => current === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '☀' : '☾'}</button><div className="role-menu-wrap" ref={roleMenuRef}><button ref={roleTriggerRef} className="role-select" type="button" aria-haspopup="menu" aria-expanded={roleMenuOpen} aria-controls="workspace-role-menu" onClick={() => setRoleMenuOpen(open => !open)}><span className="role-avatar">{initials(roleName(role))}</span><span className="role-current">{roleName(role)}</span><span className={`chevron ${roleMenuOpen ? 'chevron-open' : ''}`} aria-hidden="true">⌄</span></button>{roleMenuOpen && <div className="role-menu" id="workspace-role-menu" role="menu" aria-label="Switch workspace"><div className="role-menu-heading">Switch workspace</div>{roleOptions.map(option => <button key={option.id} className={`role-option ${role === option.id ? 'selected' : ''}`} type="button" role="menuitemradio" aria-checked={role === option.id} onClick={() => { setRole(option.id); setView('overview'); setRoleMenuOpen(false); }}><span className="role-option-icon" aria-hidden="true">{option.icon}</span><span className="role-option-copy"><b>{option.label}</b><small>{option.detail}</small></span>{role === option.id && <span className="role-option-check" aria-hidden="true">✓</span>}</button>)}</div>}</div></div></header>

      <section className="content">
        {(error || notice) && <div className={`toast ${error ? 'toast-error' : 'toast-success'}`} role="status"><span>{error || notice}</span><button aria-label="Dismiss message" onClick={() => { setError(''); setNotice(''); }}>×</button></div>}
        {isStudent && view === 'overview' ? <section className="discover-hero"><div className="hero-glow hero-glow-one"/><div className="hero-glow hero-glow-two"/><div className="hero-copy"><span className="hero-kicker">STUDENT WORKSPACE</span><h1>Discover Campus Events</h1><p>Find something worth showing up for.</p><div className="hero-search"><label><span aria-hidden="true">⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search workshops, concerts, sports…" aria-label="Search campus events"/></label><button className="btn btn-gradient" onClick={() => document.getElementById('event-discovery')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Explore events <span>→</span></button></div></div><div className="hero-art" aria-hidden="true"><span className="hero-orbit hero-orbit-one"/><span className="hero-orbit hero-orbit-two"/><span className="hero-art-label">YOUR NEXT CAMPUS MOMENT</span><b>Make<br/>memories.</b><span className="hero-art-spark">✦</span></div></section> : <div className="page-heading"><div><div className="eyebrow">{roleName(role).toUpperCase()} WORKSPACE</div><h1>{heading}</h1><p>{isStudent ? 'Find something worth showing up for.' : isAdmin ? 'Review campus activity and manage events.' : 'Create campus events and follow participation.'}</p></div>{isManager && <button className="btn btn-primary" disabled={!organizerId} title={!organizerId ? 'Organizer workspace is unavailable' : ''} onClick={() => { setModalEvent(null); setEventModalOpen(true); }}><span>＋</span> Create event</button>}</div>}

        {loading ? <div className="loading"><span className="spinner"/> Loading campus data…</div> : <>
          {view !== 'registrations' && view !== 'profile' && <div className="stats-row">
            {(isStudent
              ? [['Available events', String(availableEvents), 'Open with seats available', '▦'], ['Your registrations', String(myRegistrations.length), 'Events you joined', '✓'], ['Campus registrations', String(registrations.length), 'Across all events', '◉']]
              : isAdmin
                ? [['Total events', String(myEvents.length), 'Across campus', '▦'], ['Students', String(studentCount), 'Student profiles', '♙'], ['Total registrations', String(totalRegistered), 'Students attending', '✓']]
                : [['Total events', String(myEvents.length), 'Created by you', '▦'], ['Participants', String(totalRegistered), 'Across your events', '♙'], ['Open events', String(openEventCount), 'Accepting registrations', '✓'], ['Closed events', String(closedEventCount), 'Registration paused', '◉']]
            ).map(([label, value, sub, icon]) => <div className="stat-card" key={label}><div className="stat-top"><span>{label}</span><span className="stat-icon">{icon}</span></div><strong>{value}</strong><small>{sub}</small></div>)}
          </div>}

          {view === 'profile' && isStudent ? <StudentProfile profile={profiles.student || users.find(user => String(user.id) === String(studentId))} registrations={myRegistrations} events={events} onProfileUpdated={updated => {
            setProfiles(current => ({ ...current, student: updated }));
            setUsers(current => [...current.filter(user => String(user.id) !== String(updated.id)), updated]);
            localStorage.setItem('campusconnect.workspace.student', JSON.stringify(updated));
          }}/>
            : view === 'analytics' ? <AnalyticsDashboard events={myEvents} registrations={registrations} />
            : view === 'registrations' && isStudent ? <section className="section"><div className="section-head"><div><h2>Your registrations</h2><p>Events you have signed up for</p></div><span className="pill pill-blue">{myRegistrations.length} registered</span></div>{myRegistrations.length ? <div className="event-grid">{myRegistrations.map(row => { const event = events.find(item => String(item.id) === String(row.event_id)); return event && <EventCard key={row.id || event.id} event={event} count={eventCount(event, registrations)} role="student" profileReady={Boolean(studentId)} registered busy={busy} onRegister={register} onCancel={cancelRegistration} onDetails={setDetailsEvent}/>; })}</div> : <Empty title="No registrations yet" text="Explore campus events and register to save your place." action="Discover events" onClick={() => setView('overview')}/>}</section>
            : view === 'registrations' && isAdmin ? <AdminRegistrations registrations={registrations} events={events} users={users} onEvent={setDetailsEvent}/>
            : view === 'calendar' ? <EventCalendar events={isStudent ? events : myEvents} registrations={registrations} onSelect={setDetailsEvent}/>
            : <section className="section" id="event-discovery"><div className="section-head"><div><h2>{isStudent ? 'Happening around campus' : isAdmin ? 'Campus events' : 'Events overview'}</h2><p>{isStudent ? 'Browse events and reserve a seat.' : 'Live event capacity and participant activity.'}</p><span className="result-count">{visibleEvents.length} matching events</span></div><div className="section-controls">{!(isStudent && view === 'overview') && <label className="search"><span>⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search events…"/></label>}<select className="filter" aria-label="Filter by registration status" value={filter} onChange={event => setFilter(event.target.value)}><option>All events</option><option value="open">Open</option><option value="full">Full</option><option value="closed">Closed</option></select><select className="filter" aria-label="Filter by event date" value={dateFilter} onChange={event => setDateFilter(event.target.value)}><option value="all">Any date</option><option value="upcoming">Upcoming</option><option value="completed">Completed</option></select><select className="filter" aria-label="Filter by event category" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}><option value="all">All categories</option>{categories.map(category => <option key={category} value={category}>{category}</option>)}</select><select className="filter" aria-label="Sort events" value={sortBy} onChange={event => setSortBy(event.target.value)}><option value="date">Event date</option><option value="newest">Newest first</option></select><button className="filter-clear" type="button" onClick={() => { setQuery(''); setFilter('All events'); setDateFilter('all'); setCategoryFilter('all'); setSortBy('date'); }}>Clear</button></div></div>
              {visibleEvents.length ? <div className="event-grid">{visibleEvents.map(event => <EventCard key={event.id} event={event} count={eventCount(event, registrations)} role={role} profileReady={Boolean(studentId)} registered={myRegistrations.some(row => String(row.event_id) === String(event.id))} busy={busy} onRegister={register} onCancel={cancelRegistration} onDetails={setDetailsEvent} onEdit={item => { setModalEvent(item); setEventModalOpen(true); }} onDelete={deleteEvent} onToggle={toggleStatus}/> )}</div> : <Empty title={isStudent ? 'No matching events' : 'No events found'} text={isStudent ? 'Try another search or check back later.' : 'Create an event to get started.'} action={isManager ? 'Create event' : null} onClick={() => { setModalEvent(null); setEventModalOpen(true); }}/>}</section>}

          {isManager && <section className="section roster-section"><div className="section-head"><div><h2>{isAdmin ? 'Registration activity' : 'Participant activity'}</h2><p>Students registered for your events</p></div><span className="live"><i/> Updating automatically</span></div><div className="table-wrap"><table><thead><tr><th>EVENT</th><th>STUDENT</th><th>EMAIL</th><th>REGISTERED</th></tr></thead><tbody>{registrations.filter(row => myEvents.some(event => String(event.id) === String(row.event_id))).map(row => { const user = users.find(item => String(item.id) === String(row.user_id)); const event = events.find(item => String(item.id) === String(row.event_id)); return <tr key={row.id || `${row.user_id}-${row.event_id}`}><td><b>{event?.title || 'Event'}</b></td><td><span className="table-person"><span className="mini-avatar">{initials(user?.name || user?.email)}</span>{user?.name || user?.full_name || 'Student'}</span></td><td>{user?.email || '—'}</td><td>{row.created_at ? formatDate(row.created_at) : '—'}</td></tr>; })}{!registrations.some(row => myEvents.some(event => String(event.id) === String(row.event_id))) && <tr><td colSpan="4" className="empty-cell">No students registered yet.</td></tr>}</tbody></table></div></section>}
        </>}
      </section>
    </main>

    {eventModalOpen && <EventModal key={modalEvent?.id || 'new-event'} event={modalEvent} busy={busy === 'save-event'} onClose={() => { setEventModalOpen(false); setModalEvent(null); }} onSave={saveEvent}/>}
    {detailsEvent && <DetailsModal event={detailsEvent} count={eventCount(detailsEvent, registrations)} showParticipants={isManager} users={users} registrations={registrations} close={() => setDetailsEvent(null)}/>}
  </div>;
}

const artStyles = ['art-blue', 'art-violet', 'art-orange', 'art-mint'];
function StudentProfile({ profile, registrations, events, onProfileUpdated }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ name: '', student_id: '', department: '', college_name: '', phone: '', bio: '' });
  const [imageFile, setImageFile] = useState(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [historyFilter, setHistoryFilter] = useState('all');
  const personName = profile?.name || profile?.full_name || '';
  const imagePreview = useMemo(() => imageFile ? URL.createObjectURL(imageFile) : '', [imageFile]);
  useEffect(() => () => { if (imagePreview) URL.revokeObjectURL(imagePreview); }, [imagePreview]);
  const avatarUrl = removeAvatar ? '' : imagePreview || profile?.avatar_url || '';
  const realEmail = profile?.email && !String(profile.email).toLowerCase().endsWith('.invalid') ? profile.email : '';
  const getEvent = row => events.find(item => String(item.id) === String(row.event_id));
  const isPast = event => Boolean(event?.event_date && new Date(`${String(event.event_date).slice(0, 10)}T23:59:59`) < new Date());
  const completedCount = registrations.filter(row => isPast(getEvent(row))).length;
  const upcomingCount = registrations.length - completedCount;
  const visibleRows = registrations.filter(row => historyFilter === 'all' || (historyFilter === 'completed' ? isPast(getEvent(row)) : historyFilter === 'upcoming' ? !isPast(getEvent(row)) : false));
  const startEdit = () => {
    setDraft({ name: profile?.name || profile?.full_name || '', student_id: profile?.student_id || profile?.student_number || '', department: profile?.department || profile?.major || profile?.program || '', college_name: profile?.college_name || '', phone: profile?.phone || '', bio: profile?.bio || '' });
    setImageFile(null); setRemoveAvatar(false); setMessage(''); setError(''); setEditing(true);
  };
  const cancelEdit = () => { setEditing(false); setImageFile(null); setRemoveAvatar(false); setError(''); };
  const saveProfile = async event => {
    event.preventDefault();
    if (!profile?.id) { setError('The student profile is still loading. Refresh and try again.'); return; }
    const hasExistingName = Boolean(profile?.name || profile?.full_name);
    if (hasExistingName && !draft.name.trim()) { setError('Enter your name before saving.'); return; }
    const updates = { ...draft };
    if (!updates.name.trim()) delete updates.name;
    setSaving(true); setError(''); setMessage('');
    try {
      const response = await request(`/users/workspace-profile/${encodeURIComponent(profile.id)}`, { method: 'PUT', body: JSON.stringify(updates) });
      let updated = response.profile;
      if (imageFile) updated = (await uploadProfileImage(profile.id, imageFile)).profile;
      else if (removeAvatar) updated = (await request(`/users/workspace-profile/${encodeURIComponent(profile.id)}/avatar`, { method: 'DELETE' })).profile;
      onProfileUpdated(updated);
      setEditing(false); setImageFile(null); setRemoveAvatar(false); setMessage('Profile saved successfully.');
    } catch (saveError) { setError(saveError.message || 'Could not save your profile.'); }
    finally { setSaving(false); }
  };
  const field = (key, label, limit, type = 'text') => <label className="profile-form-field" key={key}><span>{label}</span>{key === 'bio' ? <textarea maxLength={limit} rows="4" value={draft[key]} onChange={event => setDraft(current => ({ ...current, [key]: event.target.value }))} placeholder={`Add your ${label.toLowerCase()}`}/> : <input type={type} maxLength={limit} value={draft[key]} onChange={event => setDraft(current => ({ ...current, [key]: event.target.value }))} placeholder={`Add your ${label.toLowerCase()}`}/>}</label>;
  const details = [['Student ID', profile?.student_id || profile?.student_number], ['Department', profile?.department || profile?.major || profile?.program], ['College', profile?.college_name], ['Email', realEmail], ['Phone', profile?.phone], ['About', profile?.bio]];
  return <section className="section profile-layout">
    {message && <div className="profile-feedback profile-feedback-success" role="status">{message}</div>}{error && <div className="profile-feedback profile-feedback-error" role="alert">{error}</div>}
    <article className="profile-hero-card"><div className="profile-hero-glow"/><div className="profile-hero-content"><div className="profile-avatar-wrap">{avatarUrl ? <img className="profile-avatar-image" src={avatarUrl} alt="Student profile"/> : <div className="profile-avatar profile-avatar-large">{personName ? initials(personName) : 'CC'}</div>}<span className="profile-avatar-status" aria-hidden="true"/></div><div className="profile-hero-copy"><span className="profile-overline">YOUR CAMPUS PROFILE</span><h2>{personName || 'Student profile'}</h2><div className="profile-hero-meta"><span className="profile-role-badge">♙ Student</span><span>{profile?.department || profile?.major || profile?.program || 'Department not provided'}</span></div><p>{profile?.bio || 'Your profile information and event activity in one place.'}</p></div><button className="btn profile-edit-button" type="button" onClick={editing ? cancelEdit : startEdit}>{editing ? 'Cancel editing' : '✎ Edit profile'}</button></div></article>
    <div className="profile-stat-grid"><article className="profile-stat-card"><span className="profile-stat-icon profile-icon-blue">▣</span><div><strong>{registrations.length}</strong><span>Total registrations</span></div></article><article className="profile-stat-card"><span className="profile-stat-icon profile-icon-cyan">◷</span><div><strong>{upcomingCount}</strong><span>Upcoming events</span></div></article><article className="profile-stat-card"><span className="profile-stat-icon profile-icon-purple">✓</span><div><strong>{completedCount}</strong><span>Completed events</span></div></article><article className="profile-stat-card"><span className="profile-stat-icon profile-icon-muted">—</span><div><strong>—</strong><span>Attendance not tracked</span></div></article></div>
    <div className="profile-content-grid"><section className="profile-panel"><div className="profile-panel-heading"><div><span className="profile-overline">PERSONAL</span><h3>Personal information</h3><p>Details saved to your CampusConnect workspace profile.</p></div></div>{editing ? <form onSubmit={saveProfile} className="profile-edit-form" noValidate><div className="profile-avatar-editor"><div className="profile-avatar-preview">{avatarUrl ? <img src={avatarUrl} alt="Selected profile preview"/> : initials(draft.name) || 'CC'}</div><div><b>Profile picture</b><p>JPG, PNG or WEBP · up to 5 MB</p><div className="profile-avatar-actions"><label className="btn btn-outline profile-file-button">Choose image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => { const file = event.target.files?.[0]; if (!file) return; if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Choose a JPG, PNG, or WEBP image.'); return; } if (file.size > 5 * 1024 * 1024) { setError('Images must be 5 MB or smaller.'); return; } setError(''); setRemoveAvatar(false); setImageFile(file); }}/></label>{(avatarUrl || profile?.avatar_url) && <button type="button" className="btn btn-outline" onClick={() => { setImageFile(null); setRemoveAvatar(true); }}>Remove picture</button>}</div></div></div><div className="profile-form-grid">{field('name', 'Full name', 100)}{field('student_id', 'Student ID', 50)}{field('department', 'Department', 100)}{field('college_name', 'College name', 150)}{field('phone', 'Phone number', 30, 'tel')}{field('bio', 'Profile description', 500)}</div><div className="profile-form-actions"><button className="btn btn-outline" type="button" onClick={cancelEdit} disabled={saving}>Cancel</button><button className="btn btn-primary" type="submit" disabled={saving}>{saving ? <><span className="spinner"/> Saving…</> : 'Save changes'}</button></div></form> : <div className="profile-info-grid">{details.map(([label, value]) => <div className="profile-info-item" key={label}><span>{label}</span><b className={!value ? 'profile-not-provided' : ''}>{value || 'Not provided'}</b></div>)}</div>}</section>
      <section className="profile-panel profile-history-panel"><div className="profile-panel-heading profile-history-head"><div><span className="profile-overline">YOUR ACTIVITY</span><h3>Registration history</h3><p>Current registrations from the campus database.</p></div><span className="pill pill-blue">{registrations.length} total</span></div><div className="profile-filter-row">{[['all', 'All'], ['upcoming', 'Upcoming'], ['completed', 'Completed'], ['cancelled', 'Cancelled']].map(([id, label]) => <button type="button" key={id} className={`profile-filter ${historyFilter === id ? 'active' : ''}`} onClick={() => setHistoryFilter(id)}>{label}</button>)}</div>{historyFilter === 'cancelled' ? <div className="profile-history-empty"><span>↶</span><b>Cancelled history is not stored</b><p>Cancelled registrations are deleted from the current database schema.</p></div> : visibleRows.length ? <div className="profile-history-list">{visibleRows.map(row => { const event = getEvent(row); const past = isPast(event); return <article className="profile-history-row" key={row.id || `${row.user_id}-${row.event_id}`}><img src={event?.image_url || (event ? eventFallbackImage(event) : '')} alt="" onError={e => { e.currentTarget.style.visibility = 'hidden'; }}/><div className="profile-history-event"><b>{event?.title || 'Event details unavailable'}</b><span>{event?.event_date ? formatDate(event.event_date) : 'Event date not provided'}{event?.location ? ` · ${event.location}` : ''}</span><small>Registered {row.created_at ? new Date(row.created_at).toLocaleDateString() : 'date not provided'}</small></div><div className="profile-history-status"><span className={`pill ${past ? 'pill-gray' : 'pill-green'}`}>{past ? 'Completed' : 'Upcoming'}</span><small>Attendance not tracked · QR pass unavailable</small></div></article>; })}</div> : <div className="profile-history-empty"><span>▣</span><b>{historyFilter === 'all' ? 'No registrations yet' : `No ${historyFilter} events`}</b><p>{historyFilter === 'all' ? 'Your registrations will appear here when you join an event.' : 'There are no registrations in this category.'}</p></div>}</section></div>
    <p className="profile-identity-note">This workspace has no login system. Its profile ID is stored in this browser and is not proof of a verified student identity.</p>
  </section>;
}

function AnalyticsDashboard({ events, registrations }) {
  const eventRows = events.map(event => ({ event, count: eventCount(event, registrations) }))
    .sort((a, b) => b.count - a.count || String(a.event.title || '').localeCompare(String(b.event.title || '')))
    .slice(0, 6);
  const maxEventCount = Math.max(1, ...eventRows.map(row => row.count));
  const statusCounts = {
    open: events.filter(event => eventStatus(event, eventCount(event, registrations)) === 'open').length,
    full: events.filter(event => eventStatus(event, eventCount(event, registrations)) === 'full').length,
    closed: events.filter(event => eventStatus(event, eventCount(event, registrations)) === 'closed').length,
  };
  const months = Array.from({ length: 6 }, (_, index) => {
    const month = new Date();
    month.setDate(1);
    month.setMonth(month.getMonth() - (5 - index));
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
    const label = month.toLocaleDateString(undefined, { month: 'short' });
    const count = registrations.filter(row => String(row.created_at || '').slice(0, 7) === key).length;
    return { key, label, count };
  });
  const maxMonthCount = Math.max(1, ...months.map(month => month.count));
  if (!events.length && !registrations.length) return <Empty title="No analytics to show yet" text="Event and registration charts will appear when Supabase has activity."/>;
  return <section className="section analytics-grid">
    <article className="chart-card"><div className="chart-heading"><div><h2>Registrations over time</h2><p>Monthly registrations from saved records</p></div><span className="chart-mark">6 months</span></div><div className="month-chart">{months.map(month => <div className="month-column" key={month.key}><div className="month-bar-track"><i title={`${month.count} registrations`} style={{ height: `${month.count ? Math.max(5, month.count / maxMonthCount * 100) : 0}%` }}/></div><b>{month.count}</b><span>{month.label}</span></div>)}</div></article>
    <article className="chart-card"><div className="chart-heading"><div><h2>Event status</h2><p>Current event availability</p></div></div><div className="status-chart">{[['Open', statusCounts.open, 'status-open'], ['Full', statusCounts.full, 'status-full'], ['Closed', statusCounts.closed, 'status-closed']].map(([label, count, className]) => <div className="status-chart-row" key={label}><div className="status-chart-label"><span className={`status-dot ${className}`}/><span>{label}</span><b>{count}</b></div><div className="status-track"><i className={className} style={{ width: `${events.length ? count / events.length * 100 : 0}%` }}/></div></div>)}</div></article>
    <article className="chart-card chart-card-wide"><div className="chart-heading"><div><h2>Registrations by event</h2><p>Top events by current participant count</p></div></div>{eventRows.length ? <div className="event-chart">{eventRows.map(({ event, count }) => <div className="event-chart-row" key={event.id}><span title={event.title}>{event.title || 'Untitled event'}</span><div className="event-chart-track"><i style={{ width: `${count ? Math.max(4, count / maxEventCount * 100) : 0}%` }}/></div><b>{count}</b></div>)}</div> : <p className="chart-empty">No events have been created yet.</p>}</article>
  </section>;
}

function EventCalendar({ events, registrations, onSelect }) {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const monthLabel = month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const days = Array.from({ length: cellCount }, (_, index) => {
    const day = index - firstWeekday + 1;
    if (day < 1 || day > daysInMonth) return null;
    const dateKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { day, dateKey, events: events.filter(event => String(event.event_date || '').slice(0, 10) === dateKey) };
  });
  return <section className="section calendar-section">
    <div className="calendar-toolbar"><div><h2>{monthLabel}</h2><p>Events scheduled on their database dates</p></div><div className="calendar-nav"><button className="btn btn-secondary" onClick={() => setMonth(new Date(year, monthIndex - 1, 1))} aria-label="Previous month">←</button><button className="btn btn-secondary" onClick={() => setMonth(new Date(today.getFullYear(), today.getMonth(), 1))}>Today</button><button className="btn btn-secondary" onClick={() => setMonth(new Date(year, monthIndex + 1, 1))} aria-label="Next month">→</button></div></div>
    <div className="calendar-grid" role="grid" aria-label={`${monthLabel} event calendar`}>
      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => <div className="calendar-weekday" role="columnheader" key={day}>{day}</div>)}
      {days.map((cell, index) => cell ? <div className={`calendar-day ${cell.dateKey === todayKey ? 'today' : ''}`} role="gridcell" key={cell.dateKey}><span className="calendar-day-number">{cell.day}</span><div className="calendar-day-events">{cell.events.slice(0, 3).map(event => {
        const status = eventStatus(event, eventCount(event, registrations));
        return <button key={event.id} className={`calendar-event calendar-${status}`} title={`${event.title}${event.event_time ? ` · ${event.event_time}` : ''}`} onClick={() => onSelect(event)}><b>{event.event_time ? String(event.event_time).slice(0, 5) : 'Event'}</b><span>{event.title || 'Untitled event'}</span></button>;
      })}{cell.events.length > 3 && <span className="calendar-more">+{cell.events.length - 3} more</span>}</div></div> : <div className="calendar-day outside-month" key={`outside-${index}`} aria-hidden="true"/>)}
    </div>
    {!events.some(event => String(event.event_date || '').slice(0, 7) === `${year}-${String(monthIndex + 1).padStart(2, '0')}`) && <div className="calendar-empty">No events scheduled this month.</div>}
  </section>;
}

function EventCard({ event, count, role, profileReady = true, registered, busy, onRegister, onCancel, onDetails, onEdit, onDelete, onToggle }) {
  const fallbackImage = eventFallbackImage(event);
  const [imageSrc, setImageSrc] = useState(event.image_url || fallbackImage);
  useEffect(() => setImageSrc(event.image_url || fallbackImage), [event.id, event.image_url, fallbackImage]);
  const hasCapacity = event.capacity !== null && event.capacity !== undefined && event.capacity !== '' && Number.isFinite(Number(event.capacity));
  const capacity = hasCapacity ? Number(event.capacity) : null;
  const seatsLeft = capacity === null ? null : Math.max(0, capacity - count);
  const status = String(event.status || 'open').toLowerCase();
  const closed = status !== 'open';
  const full = capacity !== null && count >= capacity;
  const studentView = role === 'student';
  const style = artStyles[Math.abs(String(event.id).split('').reduce((sum, char) => sum + char.charCodeAt(0), 0)) % artStyles.length];
  const pill = closed ? 'Closed' : full ? 'Full' : registered ? 'Registered' : 'Open';
  const pillClass = closed ? 'pill-gray' : full ? 'pill-orange' : registered ? 'pill-blue' : 'pill-green';
  return <article className="event-card">
    <button className={`event-art ${style}`} onClick={() => onDetails(event)} aria-label={`View ${event.title}`}><img className="event-photo" src={imageSrc || undefined} alt="" loading="lazy" onError={() => setImageSrc(current => current === fallbackImage ? '' : fallbackImage)}/><span className="image-shade"/><span className="art-tag">{eventCategory(event)}</span><span className="image-view-label">View event <b>↗</b></span></button>
    <div className="event-body"><div className="event-meta"><span className={`pill ${pillClass}`}>{pill}</span><span className="event-date">{formatDate(event.event_date)}</span></div>
      <h3>{event.title || 'Untitled event'}</h3><p className="event-description">{event.description || 'Join your campus community for this event.'}</p>
      <div className="event-info"><span>⌖ {event.location || 'Location to be announced'}</span><span>◷ {event.event_time || 'Time to be announced'}</span></div>
      <div className="capacity"><div className="capacity-label"><span>{count} registered</span><span>{seatsLeft === null ? 'No seat limit' : `${seatsLeft} ${seatsLeft === 1 ? 'seat' : 'seats'} left`}</span></div>{capacity > 0 && <div className="progress" role="progressbar" aria-label={`Event capacity for ${event.title}`} aria-valuemin="0" aria-valuemax={capacity} aria-valuenow={Math.min(count, capacity)}><i style={{ width: `${Math.min(100, count / capacity * 100)}%` }}/></div>}</div>
      <div className="card-actions">{studentView ? registered
        ? <button className="btn btn-secondary" disabled={busy === `cancel-${event.id}`} onClick={() => onCancel(event)}>{busy === `cancel-${event.id}` ? 'Cancelling…' : 'Cancel registration'}</button>
        : <button className="btn btn-primary" disabled={!profileReady || closed || full || busy === `register-${event.id}`} onClick={() => onRegister(event)}>{busy === `register-${event.id}` ? 'Registering…' : !profileReady ? 'Preparing profile…' : closed ? 'Registration closed' : full ? 'Event full' : 'Register for event'}</button>
        : <><button className="btn btn-secondary" title="View participants" onClick={() => onDetails(event)}>Participants <span className="count-bubble">{count}</span></button><button className="icon-btn edit-icon" title="Edit event" aria-label="Edit event" onClick={() => onEdit(event)}>✎</button><button className="icon-btn close-icon" title={closed ? 'Reopen registration' : 'Close registration'} aria-label={closed ? 'Open event' : 'Close event'} onClick={() => onToggle(event)}>{closed ? '◉' : '⊘'}</button><button className="icon-btn danger-icon" title="Delete event" aria-label="Delete event" onClick={() => onDelete(event)}>⌫</button></>}</div>
    </div>
  </article>;
}

function Empty({ title, text, action, onClick }) { return <div className="empty"><span>✦</span><h3>{title}</h3><p>{text}</p>{action && <button className="btn btn-primary" onClick={onClick}>{action}</button>}</div>; }

function AdminRegistrations({ registrations, events, users, onEvent }) {
  return <section className="section roster-section"><div className="section-head"><div><h2>All registrations</h2><p>Every student and event registration</p></div><span className="pill pill-blue">{registrations.length} total</span></div><div className="table-wrap"><table><thead><tr><th>EVENT</th><th>STUDENT</th><th>EMAIL</th><th>REGISTERED</th><th>DETAILS</th></tr></thead><tbody>{registrations.map(row => { const event = events.find(item => String(item.id) === String(row.event_id)); const user = users.find(item => String(item.id) === String(row.user_id)); return <tr key={row.id || `${row.user_id}-${row.event_id}`}><td><b>{event?.title || 'Event'}</b></td><td>{user?.name || user?.full_name || 'Student'}</td><td>{user?.email || '—'}</td><td>{row.created_at ? formatDate(row.created_at) : '—'}</td><td>{event && <button className="text-button" onClick={() => onEvent(event)}>View event</button>}</td></tr>; })}{!registrations.length && <tr><td colSpan="5" className="empty-cell">No registrations yet.</td></tr>}</tbody></table></div></section>;
}

function EventModal({ event, busy, onClose, onSave }) {
  const [title, setTitle] = useState(event?.title || '');
  const [description, setDescription] = useState(event?.description || '');
  const [category, setCategory] = useState(event?.category || (event ? eventCategory(event) : 'Workshop'));
  const [eventDate, setEventDate] = useState(event?.event_date || '');
  const [eventTime, setEventTime] = useState(String(event?.event_time || '').slice(0, 5));
  const [location, setLocation] = useState(event?.location || '');
  const [capacity, setCapacity] = useState(event?.capacity ?? 100);
  const [status, setStatus] = useState(String(event?.status || 'open').toLowerCase());
  const [imageFile, setImageFile] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  useEffect(() => {
    if (!imageFile) { setPreviewUrl(''); return undefined; }
    const url = URL.createObjectURL(imageFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);
  const chooseImage = file => {
    setUploadError('');
    if (!file) { setImageFile(null); return; }
    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) { setUploadError('Choose a JPG, PNG, or WEBP image.'); return; }
    if (file.size > 5 * 1024 * 1024) { setUploadError('Choose an image no larger than 5 MB.'); return; }
    setRemoveImage(false);
    setImageFile(file);
  };
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><form className="modal event-form" onSubmit={e => { e.preventDefault(); if (!uploadError) onSave({ title, description, category, event_date: eventDate, event_time: eventTime, location, capacity, status }, { imageFile, removeImage }); }}>
    <div className="modal-head"><div><span className="eyebrow">EVENT DETAILS</span><h2>{event ? 'Edit event' : 'Create an event'}</h2></div><button type="button" className="icon-btn" aria-label="Close event form" onClick={onClose}>×</button></div>
    <p className="modal-copy">Set the event details and available seats.</p>
    <label className="field-label">Event name<input required maxLength="140" value={title} onChange={e => setTitle(e.target.value)} placeholder="Campus innovation night"/></label>
    <label className="field-label">Category<select value={category} onChange={e => setCategory(e.target.value)}><option>Workshop</option><option>Hackathon</option><option>AI & technology</option><option>Sports</option><option>Culture & music</option><option>Seminar</option><option>Exhibition</option><option>Other</option></select></label>
    <label className="field-label">Description<textarea rows="3" value={description} onChange={e => setDescription(e.target.value)} placeholder="What should students know?"/></label>
    <div className="image-upload-field"><span className="field-label">Event image <small>JPG, PNG, WEBP · up to 5 MB</small></span><div className={`image-upload-preview ${previewUrl || (!removeImage && event?.image_url) ? 'has-image' : ''}`}>{(previewUrl || (!removeImage && event?.image_url)) && <img src={previewUrl || event.image_url} alt="Event image preview"/>}<div className="image-upload-copy"><b>{previewUrl ? imageFile?.name : event?.image_url && !removeImage ? 'Current event image' : 'Show students what to expect'}</b><span>{busy ? 'Uploading image…' : 'Choose a photo for this event card.'}</span></div></div><div className="image-upload-actions"><label className="btn btn-secondary upload-picker">{event?.image_url ? 'Replace image' : 'Choose image'}<input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" onChange={e => chooseImage(e.target.files?.[0])}/></label>{(imageFile || event?.image_url) && <button type="button" className="text-button" onClick={() => { setImageFile(null); setRemoveImage(Boolean(event?.image_url)); setUploadError(''); }}>Remove image</button>}</div>{busy && <div className="upload-progress" role="progressbar" aria-label="Uploading event image"/>}{uploadError && <span className="field-error">{uploadError}</span>}</div>
    <div className="form-row"><label className="field-label">Date<input type="date" value={eventDate} onChange={e => setEventDate(e.target.value)}/></label><label className="field-label">Time<input type="time" value={eventTime} onChange={e => setEventTime(e.target.value)}/></label></div>
    <label className="field-label">Location<input value={location} onChange={e => setLocation(e.target.value)} placeholder="Building and room"/></label>
    <label className="field-label">Maximum seats<input required type="number" min="1" max="100000" value={capacity} onChange={e => setCapacity(e.target.value)}/></label>
    {event && <label className="field-label">Registration status<select value={status} onChange={e => setStatus(e.target.value)}><option value="open">Open</option><option value="closed">Closed</option></select></label>}
    <div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || Boolean(uploadError)}>{busy ? imageFile ? 'Saving and uploading…' : 'Saving…' : event ? 'Save changes' : 'Publish event'}</button></div>
  </form></div>;
}

function DetailsModal({ event, count, showParticipants, users, registrations, close }) {
  const participants = registrations.filter(row => String(row.event_id) === String(event.id));
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}><div className="modal detail-modal"><div className="modal-head"><div><span className="eyebrow">{showParticipants ? `PARTICIPANTS · ${count}` : 'EVENT DETAILS'}</span><h2>{event.title}</h2></div><button className="icon-btn" aria-label="Close event details" onClick={close}>×</button></div>
    <p className="modal-copy">{event.description || 'Join your campus community for this event.'}</p><div className="detail-facts"><span><b>Date</b>{formatDate(event.event_date)}</span><span><b>Time</b>{event.event_time || 'To be announced'}</span><span><b>Location</b>{event.location || 'To be announced'}</span><span><b>Seats</b>{event.capacity == null ? 'No seat limit' : `${Math.max(0, Number(event.capacity) - count)} left of ${event.capacity}`}</span></div>
    <img className="detail-image" src={event.image_url || eventFallbackImage(event)} alt={`Event banner for ${event.title}`} onError={e => { e.currentTarget.style.display = 'none'; }}/>
    {showParticipants && <><div className="participant-export-head"><h3 className="participants-heading">Registered students <span>{count}</span></h3><div className="participant-export-actions"><a className="btn btn-secondary" href={`${API}/events/${encodeURIComponent(event.id)}/participants.xlsx`} download>Download Excel</a><a className="btn btn-secondary" href={`${API}/events/${encodeURIComponent(event.id)}/participants.pdf`} download>Download PDF</a></div></div><div className="participants">{participants.length ? participants.map(row => { const user = users.find(item => String(item.id) === String(row.user_id)); return <div className="participant" key={row.id || `${row.user_id}-${row.event_id}`}><span className="mini-avatar">{initials(user?.name || user?.email)}</span><div><b>{user?.name || user?.full_name || 'Student'}</b><small>{user?.email || 'Email unavailable'}</small></div><span className="participant-date">{row.created_at ? formatDate(row.created_at) : 'Registered'}</span></div>; }) : <div className="empty-cell">No students registered yet.</div>}</div><p className="export-note">Attendance tracking is not enabled yet; exports label attendance as “Not tracked.”</p></>}
    <div className="modal-actions"><button className="btn btn-primary" onClick={close}>Done</button></div>
  </div></div>;
}

createRoot(document.getElementById('root')).render(<App/>);
