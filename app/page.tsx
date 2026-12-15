'use client';

import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Sidebar from '@/components/Sidebar';
import TapriHeader from '@/components/TapriHeader';
import MetricsRow from '@/components/MetricsRow';
import TodayDutyCard from '@/components/TodayDutyCard';
import ChaiCalendar from '@/components/ChaiCalendar';
import MyGroupsSection from '@/components/MyGroupsSection';
import { RecentActivityCard, NotificationsCard } from '@/components/RecentActivitySection';
import FooterRibbon from '@/components/FooterRibbon';
import MobileBottomNav from '@/components/MobileBottomNav';
import GuestWelcomeView from '@/components/landing/GuestWelcomeView';

const CompleteDutyModal = dynamic(() => import('@/components/modals/CompleteDutyModal'), { ssr: false });
const CreateGroupModal = dynamic(() => import('@/components/modals/CreateGroupModal'), { ssr: false });
const EditGroupModal = dynamic(() => import('@/components/modals/EditGroupModal'), { ssr: false });
const SwapDutyModal = dynamic(() => import('@/components/modals/SwapDutyModal'), { ssr: false });
const HistoryModal = dynamic(() => import('@/components/modals/HistoryModal'), { ssr: false });
const CustomerAuthModal = dynamic(() => import('@/components/modals/CustomerAuthModal'), { ssr: false });

interface DutyItem {
  _id: string;
  dutyDate: string;
  status: string;
  assignedUserId: {
    _id: string;
    name: string;
    avatar?: string;
  };
}

interface NotificationItem {
  _id: string;
  title: string;
  message: string;
  read: boolean;
  timeAgoText?: string;
  createdAt?: string | Date;
}

interface ActivityItem {
  _id: string;
  action: string;
  reason?: string;
  createdAt?: string | Date;
}

interface DashboardData {
  todayStr?: string;
  currentUser?: {
    name: string;
    avatar: string;
    email: string;
  };
  currentGroup?: {
    _id: string;
    name: string;
    description?: string;
    role: string;
    inviteCode?: string;
    workingDays?: number[];
  };
  members?: Array<{
    userId: {
      _id: string;
      name: string;
      avatar?: string;
    };
  }>;
  todayDuty?: {
    _id: string;
    dutyDate: string;
    status?: string;
    assignedUserId?: {
      _id: string;
      name: string;
      avatar?: string;
    };
    paidByUser?: {
      _id: string;
      name: string;
      avatar?: string;
      email?: string;
    } | null;
    guestPayerName?: string;
    paidAmount?: number;
  };
  lastBillAmount?: number;
  stats?: {
    myGroupsCount: number;
    chaiDaysThisMonth: number;
    totalExpenses: number;
    groupActiveRate: string;
  };
  calendarDuties?: DutyItem[];
  upcomingSchedule?: Array<{ dutyDate: string; assignedUserId?: { name: string } }>;
  groups?: Array<{
    _id: string;
    name: string;
    description?: string;
    role: 'admin' | 'member';
    isDefault?: boolean;
    canDelete?: boolean;
    memberCount: number;
    workingDaysCount: number;
    bannerImage?: string;
    nextDuty?: {
      date: string;
      assignedTo: string;
      isUser: boolean;
    } | null;
  }>;
  recentActivity?: ActivityItem[];
  notifications?: NotificationItem[];
  unreadNotificationsCount?: number;
}

export default function ChaiManagerDashboard() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<DashboardData | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [activeMobileTab, setActiveMobileTab] = useState('home');

  // Customer Auth & Modal States
  const [loggedInUser, setLoggedInUser] = useState<{
    _id: string;
    name: string;
    email: string;
    avatar: string;
  } | null>(null);
  const [isDemoPreview, setIsDemoPreview] = useState(false);
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [customerModalMode, setCustomerModalMode] = useState<'login' | 'register'>('register');

  // Modal States
  const [isCompleteModalOpen, setIsCompleteModalOpen] = useState(false);
  const [isCreateGroupModalOpen, setIsCreateGroupModalOpen] = useState(false);
  const [createGroupInitialTab, setCreateGroupInitialTab] = useState<'create' | 'join'>('create');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [isSwapModalOpen, setIsSwapModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isGroupsModalOpen, setIsGroupsModalOpen] = useState(false);
  const [isCalendarModalOpen, setIsCalendarModalOpen] = useState(false);
  const [isNotificationsModalOpen, setIsNotificationsModalOpen] = useState(false);
  const [holidayLoading, setHolidayLoading] = useState(false);

  // Fetch Dashboard Data
  const fetchDashboardData = useCallback(async (groupId?: string, userEmail?: string) => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (groupId) params.append('groupId', groupId);
      if (userEmail) params.append('userEmail', userEmail);
      
      const queryStr = params.toString();
      const url = queryStr ? `/api/dashboard?${queryStr}` : '/api/dashboard';
      const res = await fetch(url);
      const json = await res.json();
      if (json.userNotFound) {
        setLoggedInUser(null);
        setIsDemoPreview(false);
        setSelectedGroupId('');
        try {
          localStorage.removeItem('bhabhi_chai_user');
        } catch {
          // ignore
        }
      }
      if (json.success) {
        setData(json);
        if (json.currentGroup?._id) {
          setSelectedGroupId(json.currentGroup._id);
        }
      }
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    async function initDashboard() {
      try {
        // Check if user is saved in localStorage
        let savedUser: { _id: string; name: string; email: string; avatar: string } | null = null;
        try {
          const stored = localStorage.getItem('bhabhi_chai_user');
          if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed && parsed.email) {
              savedUser = parsed;
            }
          }
        } catch {
          // ignore localStorage parsing errors
        }

        const url = savedUser
          ? `/api/dashboard?userEmail=${encodeURIComponent(savedUser.email)}`
          : '/api/dashboard';

        // Don't block guest users behind a full-screen loader while demo data fetches
        if (!savedUser && !ignore) {
          setLoading(false);
        }

        const res = await fetch(url);
        const json = await res.json();
        if (!ignore && json.success) {
          if (json.userNotFound) {
            setLoggedInUser(null);
            setIsDemoPreview(false);
            setSelectedGroupId('');
            try {
              localStorage.removeItem('bhabhi_chai_user');
            } catch {
              // ignore
            }
          } else if (savedUser) {
            setLoggedInUser(savedUser);
          }
          setData(json);
          if (json.currentGroup?._id) {
            setSelectedGroupId(json.currentGroup._id);
          }
        }
      } catch (err) {
        console.error('Failed to load dashboard data:', err);
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    }
    initDashboard();
    return () => {
      ignore = true;
    };
  }, []);

  const handleLoginSuccess = (user: { _id: string; name: string; email: string; avatar: string }) => {
    setLoggedInUser(user);
    setIsDemoPreview(false);
    setSelectedGroupId('');
    try {
      localStorage.setItem('bhabhi_chai_user', JSON.stringify(user));
    } catch {
      // ignore
    }
    fetchDashboardData('', user.email);
  };

  const handleLogout = () => {
    setLoggedInUser(null);
    setIsDemoPreview(false);
    setSelectedGroupId('');
    try {
      localStorage.removeItem('bhabhi_chai_user');
    } catch {
      // ignore
    }
    fetchDashboardData('', undefined);
  };

  const openCustomerAuthModal = () => {
    setCustomerModalMode('register');
    setIsCustomerModalOpen(true);
  };

  const handleSelectGroup = (grpId: string) => {
    setSelectedGroupId(grpId);
    fetchDashboardData(grpId, loggedInUser?.email);
  };

  const handleDeleteGroup = async (grpId: string) => {
    try {
      const email = loggedInUser?.email || data?.currentUser?.email || '';
      const res = await fetch(
        `/api/groups?groupId=${encodeURIComponent(grpId)}&userEmail=${encodeURIComponent(email)}`,
        { method: 'DELETE' }
      );
      const json = await res.json();
      if (json.success) {
        const nextGroupId = grpId === selectedGroupId ? '' : selectedGroupId;
        if (grpId === selectedGroupId) {
          setSelectedGroupId('');
        }
        await fetchDashboardData(nextGroupId, loggedInUser?.email);
      } else {
        console.error(json.error || 'Failed to delete group');
      }
    } catch (err) {
      console.error('Error deleting group:', err);
    }
  };

  const handleMarkNotificationsRead = async () => {
    try {
      if (loggedInUser?.email) {
        await fetch('/api/notifications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ markAll: true, userEmail: loggedInUser.email }),
        });
      }
      if (data) {
        setData({
          ...data,
          unreadNotificationsCount: 0,
          notifications: (data.notifications || []).map((n) => ({ ...n, read: true })),
        });
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleMobileTabChange = (tab: string) => {
    setActiveMobileTab(tab);
    if (tab === 'history') {
      setIsHistoryModalOpen(true);
    } else if (tab === 'calendar') {
      document.getElementById('calendar-section')?.scrollIntoView({ behavior: 'smooth' });
    } else if (tab === 'groups') {
      document.getElementById('groups-section')?.scrollIntoView({ behavior: 'smooth' });
    } else if (tab === 'notifications') {
      document.getElementById('notifications-section')?.scrollIntoView({ behavior: 'smooth' });
    } else if (tab === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  if (loading && !data) {
    return (
      <div className="fixed inset-0 z-50 bg-[#FBF5E8] flex flex-col items-center justify-center space-y-4 overflow-hidden select-none">
        <div className="relative w-24 h-24 rounded-full overflow-hidden shadow-2xl border-2 border-[#F4B52E] bg-[#2E1408] animate-pulse">
          <img
            src="/images/chai-pe-charcha-badge.webp"
            alt="Chai Pe Charcha"
            className="w-full h-full object-contain"
          />
        </div>
        <p className="font-kalam text-2xl font-bold text-[#4A2412]">
          Garam Chai Ban Rahi Hai...
        </p>
      </div>
    );
  }

  const {
    currentUser,
    currentGroup,
    members = [],
    todayDuty,
    lastBillAmount = 0,
    stats = {
      myGroupsCount: 0,
      chaiDaysThisMonth: 0,
      totalExpenses: 0,
      groupActiveRate: '0%',
    },
    calendarDuties = [],
    upcomingSchedule = [],
    groups = [],
    recentActivity = [],
    notifications = [],
    unreadNotificationsCount = 3,
  } = data || {};

  return (
    <div className="min-h-screen flex flex-row bg-[#FBE5CC] text-[#2B211B] antialiased overflow-x-hidden">
      {/* 1. LEFT SIDEBAR (Desktop - Opens Modals for Sections, /admin for Admin Page) */}
      <Sidebar
        activeTab={activeTab}
        onTabChange={(tab) => setActiveTab(tab)}
        unreadCount={unreadNotificationsCount}
        isLoggedIn={!!loggedInUser}
        onOpenGroups={() => setIsGroupsModalOpen(true)}
        onOpenCalendar={() => setIsCalendarModalOpen(true)}
        onOpenHistory={() => setIsHistoryModalOpen(true)}
        onOpenNotifications={() => setIsNotificationsModalOpen(true)}
      />

      {/* 2. MAIN CONTENT COLUMN (Spanning full height and width next to sidebar) */}
      <div className="flex-1 flex flex-col min-w-0 xl:pl-60">
        {/* Real Mockup Tapri Counter Header Banner */}
        <TapriHeader
          currentUser={loggedInUser || currentUser}
          currentGroup={currentGroup}
          groups={groups}
          notifications={notifications}
          unreadCount={unreadNotificationsCount}
          isLoggedIn={!!loggedInUser}
          onSelectGroup={handleSelectGroup}
          onOpenCreateGroup={() => setIsCreateGroupModalOpen(true)}
          onMarkNotificationsRead={handleMarkNotificationsRead}
          onOpenHistory={() => setIsHistoryModalOpen(true)}
          onOpenAuthModal={openCustomerAuthModal}
          onLogout={handleLogout}
        />

        {/* Main Content Body */}
        {!loggedInUser && !isDemoPreview ? (
          <GuestWelcomeView
            onOpenAuth={(mode) => {
              setCustomerModalMode(mode || 'register');
              setIsCustomerModalOpen(true);
            }}
            onExploreDemo={() => setIsDemoPreview(true)}
          />
        ) : loggedInUser && groups.length === 0 ? (
          <main className="flex-1 max-w-[900px] w-full mx-auto px-4 sm:px-6 py-10 sm:py-16 flex items-center justify-center">
            <div className="w-full bg-[#FFF7EA] border-2 border-[#E2BA82] rounded-3xl p-6 sm:p-10 shadow-xl text-center">
              <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-[#F4CF96] border border-[#DEB578] flex items-center justify-center text-3xl shadow-sm">
                ☕
              </div>
              <h2 className="font-kalam text-2xl sm:text-3xl font-bold text-[#3B1D0E] mb-2">
                Swagat hai, {loggedInUser.name}!
              </h2>
              <p className="text-sm sm:text-base text-[#6E492D] max-w-lg mx-auto mb-6">
                Abhi aap kisi bhi private Chai Circle me nahi hain. Apni office team ya doston ke liye ek naya group banayein, ya invite code se apna group join karein.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setCreateGroupInitialTab('create');
                    setIsCreateGroupModalOpen(true);
                  }}
                  className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-[#1C140E] hover:bg-[#331E12] text-[#FFF4DF] font-bold text-sm shadow-md transition-all cursor-pointer"
                >
                  + Create New Chai Circle
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateGroupInitialTab('join');
                    setIsCreateGroupModalOpen(true);
                  }}
                  className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-[#F4CF96] hover:bg-[#EBC07E] text-[#2E180B] border border-[#D4A45E] font-bold text-sm shadow-sm transition-all cursor-pointer"
                >
                  Join with Invite Code
                </button>
              </div>
            </div>
          </main>
        ) : (
          <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 pt-0 pb-1 xl:pb-1">
            {/* Demo Mode Notice Banner if in demo mode */}
            {isDemoPreview && !loggedInUser && (
              <div className="mt-4 sm:mt-8 lg:mt-10 mb-4 p-3 sm:p-3.5 bg-[#FFF3DF] border-2 border-[#8B502C]/40 rounded-2xl flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 shadow-md text-xs sm:text-sm text-[#4A2412] z-30 relative">
                <div className="flex items-center gap-2">
                  <span className="text-lg">💡</span>
                  <span><strong>Demo Preview Mode:</strong> Ye sample tapri data hai. Apna real chai circle banane ke liye login karein.</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => {
                      setCustomerModalMode('register');
                      setIsCustomerModalOpen(true);
                    }}
                    className="px-3 py-1.5 bg-[#8C4610] text-[#FFF4DF] rounded-xl font-bold hover:bg-[#703509] transition-colors cursor-pointer text-xs"
                  >
                    Login / Register
                  </button>
                  <button
                    onClick={() => setIsDemoPreview(false)}
                    className="px-2.5 py-1.5 text-[#7A5A40] font-bold hover:underline cursor-pointer text-xs"
                  >
                    Exit Demo
                  </button>
                </div>
              </div>
            )}

            {/* Row 1: 4 Metrics Cards */}
            <MetricsRow
              stats={stats}
              className={isDemoPreview && !loggedInUser ? "relative w-full mt-1 sm:mt-2 z-20" : undefined}
              onManageGroups={() => setIsCreateGroupModalOpen(true)}
              onOpenCalendar={() => document.getElementById('calendar-section')?.scrollIntoView({ behavior: 'smooth' })}
              onOpenExpenses={() => setIsHistoryModalOpen(true)}
            />

            {/* Row 2: Today's Chai Duty + Chai Calendar (2 Columns side by side like Mockup) */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 sm:gap-7 xl:gap-5 mt-5 mb-10 sm:mb-12 items-stretch">
              {/* Left: Today's Chai Duty Card */}
              <div id="today-duty-section" className="xl:col-span-5 flex flex-col h-full">
                <TodayDutyCard
                  assignedUser={todayDuty?.assignedUserId || currentUser}
                  paidByName={
                    todayDuty?.guestPayerName
                      ? `${todayDuty.guestPayerName} (Guest)`
                      : todayDuty?.paidByUser?.name
                  }
                  isUserDuty={loggedInUser ? todayDuty?.assignedUserId?._id === loggedInUser._id || todayDuty?.assignedUserId?.name === loggedInUser.name : false}
                  isOffDay={!todayDuty}
                  nextDuty={
                    upcomingSchedule[0]
                      ? {
                          date: upcomingSchedule[0].dutyDate,
                          name: upcomingSchedule[0].assignedUserId?.name || 'Member',
                        }
                      : null
                  }
                  groupName={currentGroup?.name || 'Office Chai Group'}
                  dutyDateStr={todayDuty?.dutyDate ? `${todayDuty.dutyDate}` : data?.todayStr || new Date().toISOString().split('T')[0]}
                  status={todayDuty ? todayDuty.status || 'pending' : 'off_day'}
                  totalMembers={members.length || 4}
                  lastBill={lastBillAmount}
                  onMarkCompleted={() => setIsCompleteModalOpen(true)}
                  holidayLoading={holidayLoading}
                  onMarkHoliday={async () => {
                    if (!todayDuty?._id) return;
                    if (!loggedInUser || todayDuty._id.startsWith('demo-')) {
                      alert('Holiday mark karne ke liye pehle login karein.');
                      return;
                    }
                    setHolidayLoading(true);
                    try {
                      const res = await fetch('/api/duty/holiday', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          dutyId: todayDuty._id,
                          userEmail: loggedInUser.email,
                        }),
                      });
                      const json = await res.json();
                      if (!res.ok || !json.success) {
                        alert(json.error || 'Holiday mark nahi ho paya.');
                        return;
                      }
                      await fetchDashboardData(selectedGroupId || currentGroup?._id, loggedInUser.email);
                    } catch {
                      alert('Network error while marking holiday.');
                    } finally {
                      setHolidayLoading(false);
                    }
                  }}
                />
              </div>

              {/* Right: Chai Calendar & Upcoming Schedule Card */}
              <div id="calendar-section" className="xl:col-span-7 flex flex-col h-full mb-3 xl:mb-0">
                <ChaiCalendar
                  currentGroupId={currentGroup?._id}
                  calendarDuties={calendarDuties}
                  upcomingSchedule={upcomingSchedule}
                  members={members}
                  workingDays={currentGroup?.workingDays}
                  onOpenSwap={() => setIsSwapModalOpen(true)}
                />
              </div>
            </div>

            {/* Row 3: Bottom 3 Cards (My Groups, Recent Activity, Notifications - exact match!) */}
            <div id="groups-section" className="grid grid-cols-1 md:grid-cols-12 gap-5 mt-8 sm:mt-10 mb-4">
              {/* Card 1: My Groups */}
              <div className="md:col-span-12 xl:col-span-5">
                <MyGroupsSection
                  groups={groups}
                  currentGroupId={selectedGroupId || currentGroup?._id}
                  onSelectGroup={handleSelectGroup}
                  onCreateGroup={() => setIsCreateGroupModalOpen(true)}
                  onEditGroup={(id) => setEditingGroupId(id)}
                  onDeleteGroup={handleDeleteGroup}
                />
              </div>

              {/* Card 2: Recent Activity */}
              <div className="md:col-span-6 xl:col-span-4">
                <RecentActivityCard
                  recentActivity={recentActivity}
                  onViewHistory={() => setIsHistoryModalOpen(true)}
                />
              </div>

              {/* Card 3: Notifications */}
              <div id="notifications-section" className="md:col-span-6 xl:col-span-3">
                <NotificationsCard
                  notifications={notifications}
                  onClearNotifications={handleMarkNotificationsRead}
                  userEmail={loggedInUser?.email}
                />
              </div>
            </div>
          </main>
        )}

        {/* Footer Ribbon with Heritage Doodles */}
        <FooterRibbon hasBottomNav={!!loggedInUser} />
      </div>

      {/* 3. MOBILE BOTTOM NAVIGATION (only when logged in) */}
      {loggedInUser && (
        <MobileBottomNav
          activeTab={activeMobileTab}
          onTabChange={handleMobileTabChange}
        />
      )}

      {/* 4. MODALS (Lazy-loaded only when opened) */}
      {isCustomerModalOpen && (
        <CustomerAuthModal
          isOpen={isCustomerModalOpen}
          onClose={() => setIsCustomerModalOpen(false)}
          onSuccess={handleLoginSuccess}
          initialMode={customerModalMode}
        />
      )}

      {todayDuty && isCompleteModalOpen && (
        <CompleteDutyModal
          isOpen={isCompleteModalOpen}
          onClose={() => setIsCompleteModalOpen(false)}
          duty={todayDuty}
          members={members}
          onSuccess={() => fetchDashboardData(selectedGroupId, loggedInUser?.email)}
        />
      )}

      {isCreateGroupModalOpen && (
        <CreateGroupModal
          isOpen={isCreateGroupModalOpen}
          onClose={() => setIsCreateGroupModalOpen(false)}
          onSuccess={(newId) => handleSelectGroup(newId)}
          userEmail={loggedInUser?.email}
          initialTab={createGroupInitialTab}
        />
      )}

      {editingGroupId && (
        <EditGroupModal
          groupId={editingGroupId}
          isOpen={!!editingGroupId}
          onClose={() => setEditingGroupId(null)}
          onSuccess={() => fetchDashboardData(selectedGroupId, loggedInUser?.email)}
          userEmail={loggedInUser?.email}
        />
      )}

      {isSwapModalOpen && (
        <SwapDutyModal
          isOpen={isSwapModalOpen}
          onClose={() => setIsSwapModalOpen(false)}
          upcomingDuties={calendarDuties.filter((d) => d.status !== 'completed')}
          todayDutyId={todayDuty?._id}
          onSuccess={() => fetchDashboardData(selectedGroupId, loggedInUser?.email)}
        />
      )}

      {isHistoryModalOpen && (
        <HistoryModal
          isOpen={isHistoryModalOpen}
          onClose={() => {
            setIsHistoryModalOpen(false);
            setActiveTab('dashboard');
          }}
          groupId={currentGroup?._id}
          activities={recentActivity}
          totalExpenses={stats.totalExpenses}
          totalChaiDays={stats.chaiDaysThisMonth}
          onPaymentUpdated={() => fetchDashboardData(selectedGroupId, loggedInUser?.email)}
        />
      )}

      {/* My Groups Modal */}
      {isGroupsModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => {
            setIsGroupsModalOpen(false);
            setActiveTab('dashboard');
          }}
        >
          <div
            className="relative w-full max-w-3xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => {
                  setIsGroupsModalOpen(false);
                  setActiveTab('dashboard');
                }}
                className="px-3 py-1 rounded-full bg-[#3B1B0D] hover:bg-[#522915] text-[#FFF4DF] font-bold text-xs flex items-center gap-1.5 border border-[#F4B52E]/50 shadow-lg cursor-pointer"
                aria-label="Close groups modal"
              >
                <span>Close</span>
                <span>✕</span>
              </button>
            </div>
            <div className="max-h-[82vh] overflow-y-auto rounded-3xl shadow-2xl">
              <MyGroupsSection
                groups={groups}
                currentGroupId={selectedGroupId || currentGroup?._id}
                onSelectGroup={(id) => {
                  handleSelectGroup(id);
                  setIsGroupsModalOpen(false);
                  setActiveTab('dashboard');
                }}
                onCreateGroup={() => {
                  setIsGroupsModalOpen(false);
                  setIsCreateGroupModalOpen(true);
                }}
                onEditGroup={(id) => {
                  setIsGroupsModalOpen(false);
                  setEditingGroupId(id);
                }}
                onDeleteGroup={handleDeleteGroup}
              />
            </div>
          </div>
        </div>
      )}

      {/* Chai Calendar Modal */}
      {isCalendarModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => {
            setIsCalendarModalOpen(false);
            setActiveTab('dashboard');
          }}
        >
          <div
            className="relative w-full max-w-4xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => {
                  setIsCalendarModalOpen(false);
                  setActiveTab('dashboard');
                }}
                className="px-3 py-1 rounded-full bg-[#3B1B0D] hover:bg-[#522915] text-[#FFF4DF] font-bold text-xs flex items-center gap-1.5 border border-[#F4B52E]/50 shadow-lg cursor-pointer"
                aria-label="Close calendar modal"
              >
                <span>Close</span>
                <span>✕</span>
              </button>
            </div>
            <div className="max-h-[82vh] overflow-y-auto rounded-3xl shadow-2xl">
              <ChaiCalendar
                currentGroupId={currentGroup?._id}
                calendarDuties={calendarDuties}
                upcomingSchedule={upcomingSchedule}
                members={members}
                workingDays={currentGroup?.workingDays}
                onOpenSwap={() => {
                  setIsCalendarModalOpen(false);
                  setIsSwapModalOpen(true);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Notifications Modal */}
      {isNotificationsModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => {
            setIsNotificationsModalOpen(false);
            setActiveTab('dashboard');
          }}
        >
          <div
            className="relative w-full max-w-lg flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => {
                  setIsNotificationsModalOpen(false);
                  setActiveTab('dashboard');
                }}
                className="px-3 py-1 rounded-full bg-[#3B1B0D] hover:bg-[#522915] text-[#FFF4DF] font-bold text-xs flex items-center gap-1.5 border border-[#F4B52E]/50 shadow-lg cursor-pointer"
                aria-label="Close notifications modal"
              >
                <span>Close</span>
                <span>✕</span>
              </button>
            </div>
            <div className="max-h-[82vh] overflow-y-auto rounded-3xl shadow-2xl">
              <NotificationsCard
                notifications={notifications}
                onClearNotifications={handleMarkNotificationsRead}
                userEmail={loggedInUser?.email}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
