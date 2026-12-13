'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { bookingAPI, hotelAPI, hotelierAPI, payoutAPI, roomAPI } from '../services/api';
import {
  Avatar,
  Badge,
  DetailRow,
  Drawer,
  EmptyState,
  Field,
  FilterSelect,
  GhostButton,
  LoadingState,
  Modal,
  PageHeader,
  Panel,
  PanelHeader,
  PrimaryButton,
  SearchField,
  SegmentedTabs,
  SelectInput,
  StatCard,
  TableShell,
  TextInput,
} from '../components/admin/AdminUI';
import { AmenitySelector, PropertyForm, RoomForm } from '../components/admin/AdminPropertyForms';
import AdminQRScannerModal from '../components/admin/AdminQRScannerModal';
import {
  PAYMENT_META,
  PROPERTY_STATUS_META,
  VERIFICATION_META,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatNumber,
} from '../components/admin/adminUtils';

const BOOKING_STATUS_META = {
  CONFIRMED: { label: 'Confirmed', tone: 'sky' },
  CHECKED_IN: { label: 'Checked in', tone: 'emerald' },
  COMPLETED: { label: 'Completed', tone: 'slate' },
  CANCELLED: { label: 'Cancelled', tone: 'rose' },
  NO_SHOW: { label: 'No-show', tone: 'amber' },
  HELD: { label: 'Held', tone: 'amber' },
};

const HOTELIER_TABS = [
  { id: 'dashboard', label: 'Overview', icon: 'fa-chart-pie' },
  { id: 'bookings', label: 'Front Desk', icon: 'fa-bell-concierge' },
  { id: 'properties', label: 'Properties & Rooms', icon: 'fa-hotel' },
  { id: 'calendar', label: 'Inventory Calendar', icon: 'fa-calendar-days' },
  { id: 'payouts', label: 'Payouts & Bank', icon: 'fa-indian-rupee-sign' },
];

const toIsoDate = (date) => {
  const d = new Date(date);
  return d.toISOString().split('T')[0];
};

const addDaysIso = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
};

export default function HotelierScreen() {
  const {
    user,
    login,
    logout,
    switchNav,
    setIsAuthSheetOpen,
    showToast,
    fetchHotels,
    verifyBookingCode,
  } = useApp();

  const isPartner = user?.role === 'hotel_owner' || user?.role === 'admin';

  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  const [dashboard, setDashboard] = useState(null);
  const [hotels, setHotels] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [ledger, setLedger] = useState(null);

  // Front Desk / Bookings state
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState('ALL');
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [actionBusyId, setActionBusyId] = useState('');

  // Properties & Rooms state
  const [propertyFormOpen, setPropertyFormOpen] = useState(false);
  const [roomFormState, setRoomFormState] = useState({ open: false, hotel: null, room: null });
  const [amenityModal, setAmenityModal] = useState({ open: false, hotel: null, amenities: [] });
  const [formBusy, setFormBusy] = useState(false);

  // Calendar state
  const [calendarHotelId, setCalendarHotelId] = useState('');
  const [calendarDays, setCalendarDays] = useState(7);
  const [calendarData, setCalendarData] = useState([]);
  const [calendarLoading, setCalendarLoading] = useState(false);

  // Bank Details state
  const [bankHotelId, setBankHotelId] = useState('');
  const [bankForm, setBankForm] = useState({
    accountHolderName: '',
    bankName: '',
    accountNumber: '',
    ifscCode: '',
  });
  const [bankSaving, setBankSaving] = useState(false);

  const loadHotelierData = useCallback(
    async ({ notify = false } = {}) => {
      if (!isPartner) return;
      setLoading(true);
      const results = await Promise.allSettled([
        hotelierAPI.getDashboard(),
        hotelierAPI.getHotels(),
        hotelierAPI.getBookings(),
        payoutAPI.getHotelierLedger(),
      ]);

      const [dashRes, hotelsRes, bookingsRes, ledgerRes] = results;
      let hasFailure = false;

      if (dashRes.status === 'fulfilled') {
        setDashboard(dashRes.value);
      } else {
        hasFailure = true;
      }

      if (hotelsRes.status === 'fulfilled') {
        const list = hotelsRes.value?.hotels || [];
        setHotels(list);
        if (list.length > 0) {
          setCalendarHotelId((prev) => (list.some((h) => h.id === prev) ? prev : list[0].id));
          setBankHotelId((prev) => (list.some((h) => h.id === prev) ? prev : list[0].id));
        }
      } else {
        hasFailure = true;
      }

      if (bookingsRes.status === 'fulfilled') {
        const list = [...(bookingsRes.value?.bookings || [])];
        list.sort((a, b) => new Date(b.bookedAt || b.createdAt || 0) - new Date(a.bookedAt || a.createdAt || 0));
        setBookings(list);
      } else {
        hasFailure = true;
      }

      if (ledgerRes.status === 'fulfilled') {
        setLedger(ledgerRes.value);
      }

      if (hasFailure && dashRes.status === 'rejected') {
        setError(dashRes.reason?.message || 'Unable to load partner data.');
      } else {
        setError('');
      }

      if (notify) {
        showToast(hasFailure ? 'Some partner panels could not refresh.' : 'Partner console refreshed');
      }

      setLoading(false);
      setInitialLoading(false);
    },
    [isPartner, showToast]
  );

  useEffect(() => {
    if (!isPartner) {
      setInitialLoading(false);
      return;
    }
    loadHotelierData();
  }, [isPartner, loadHotelierData]);

  // Sync bank form when selected bankHotelId changes
  useEffect(() => {
    const selected = hotels.find((h) => h.id === bankHotelId);
    if (!selected) return;
    const bank = selected.bankAccount || {};
    setBankForm({
      accountHolderName: bank.accountHolderName || '',
      bankName: bank.bankName || '',
      accountNumber: bank.accountNumber || '',
      ifscCode: bank.ifscCode || '',
    });
  }, [bankHotelId, hotels]);

  // Load inventory calendar when on calendar tab or hotel/range changes
  const loadCalendar = useCallback(async () => {
    if (!isPartner || !calendarHotelId) return;
    setCalendarLoading(true);
    try {
      const startDate = toIsoDate(new Date());
      const endDate = addDaysIso(startDate, calendarDays - 1);
      const res = await hotelierAPI.getCalendar({ hotelId: calendarHotelId, startDate, endDate });
      setCalendarData(res?.calendar || []);
    } catch (err) {
      showToast(err.message || 'Failed to load inventory calendar', 'error');
      setCalendarData([]);
    } finally {
      setCalendarLoading(false);
    }
  }, [isPartner, calendarHotelId, calendarDays, showToast]);

  useEffect(() => {
    if (activeTab === 'calendar' && calendarHotelId) {
      loadCalendar();
    }
  }, [activeTab, calendarHotelId, loadCalendar]);

  const signInAsHotelier = async () => {
    setDemoBusy(true);
    try {
      await login('hotelier1@hotelfactories.com', 'Password@123');
      showToast('Signed in as Hotel Partner');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleScanPass = useCallback(
    async (code) => {
      setScannerOpen(false);
      if (verifyBookingCode) {
        await verifyBookingCode(code);
        await loadHotelierData();
      }
    },
    [verifyBookingCode, loadHotelierData]
  );

  const handleBookingAction = async (booking, action) => {
    const code = booking.bookingCode || booking.id;
    setActionBusyId(`${action}-${booking.id}`);
    try {
      if (action === 'checkin') {
        await bookingAPI.checkIn(code);
        showToast(`${booking.guestName || 'Guest'} checked in`);
      } else if (action === 'checkout') {
        await bookingAPI.checkOut(code);
        showToast(`${booking.guestName || 'Guest'} checked out`);
      } else if (action === 'noshow') {
        await bookingAPI.noShow(code, 'Marked no-show from Hotelier Front Desk');
        showToast('Booking marked as No-Show');
      }
      await loadHotelierData();
      if (selectedBooking?.id === booking.id) {
        setSelectedBooking(null);
      }
    } catch (err) {
      showToast(err.message || 'Action failed', 'error');
    } finally {
      setActionBusyId('');
    }
  };

  const handleCreateProperty = async (payload) => {
    setFormBusy(true);
    try {
      const { initialRoom, autoVerify, ...hotelPayload } = payload;
      const created = await hotelAPI.create({ ...hotelPayload, autoVerify });
      const newHotel = created?.hotel || created?.data;
      if (newHotel?.id && initialRoom) {
        await roomAPI.create({
          hotelId: newHotel.id,
          name: initialRoom.name,
          type: 'Standard',
          bedType: initialRoom.bedType || '1 King Bed',
          basePrice: Number(initialRoom.price || hotelPayload.startingPrice || 2500),
          totalInventory: Number(initialRoom.totalInventory || 5),
          image: initialRoom.image,
          status: 'AVAILABLE',
        });
      }
      setPropertyFormOpen(false);
      showToast('Property submitted successfully');
      await Promise.all([loadHotelierData(), fetchHotels()]);
      return true;
    } catch (err) {
      showToast(err.message || 'Could not create property', 'error');
      return false;
    } finally {
      setFormBusy(false);
    }
  };

  const handleSaveAmenities = async () => {
    if (!amenityModal.hotel) return;
    setFormBusy(true);
    try {
      await hotelAPI.update(amenityModal.hotel.id, { amenities: amenityModal.amenities });
      showToast(`Amenities updated for ${amenityModal.hotel.name}`);
      setAmenityModal({ open: false, hotel: null, amenities: [] });
      await Promise.all([loadHotelierData(), fetchHotels()]);
    } catch (err) {
      showToast(err.message || 'Could not update amenities', 'error');
    } finally {
      setFormBusy(false);
    }
  };

  const handleSaveRoom = async (roomPayload) => {
    if (!roomFormState.hotel) return false;
    setFormBusy(true);
    try {
      if (roomFormState.room?.id) {
        await roomAPI.update(roomFormState.room.id, roomPayload);
        showToast('Room updated');
      } else {
        await roomAPI.create({ hotelId: roomFormState.hotel.id, ...roomPayload });
        showToast('Room category added');
      }
      setRoomFormState({ open: false, hotel: null, room: null });
      await Promise.all([loadHotelierData(), fetchHotels()]);
      return true;
    } catch (err) {
      showToast(err.message || 'Could not save room', 'error');
      return false;
    } finally {
      setFormBusy(false);
    }
  };

  const handleDeleteRoom = async (room) => {
    try {
      await roomAPI.delete(room.id);
      showToast('Room removed');
      await Promise.all([loadHotelierData(), fetchHotels()]);
    } catch (err) {
      showToast(err.message || 'Could not delete room', 'error');
    }
  };

  const handleTogglePayAtHotel = async (hotel) => {
    const nextAllow = hotel?.allowPayAtHotel === false;
    const propertyName = hotel?.name || hotel?.title || 'this property';
    try {
      await hotelAPI.update(hotel.id, { allowPayAtHotel: nextAllow });
      setHotels((prev) =>
        prev.map((item) => (item.id === hotel.id ? { ...item, allowPayAtHotel: nextAllow } : item))
      );
      showToast(`Pay at Hotel ${nextAllow ? 'enabled' : 'disabled'} for ${propertyName}`);
      await Promise.all([loadHotelierData(), fetchHotels()]);
    } catch (err) {
      showToast(err.message || 'Could not update property setting', 'error');
    }
  };

  const handleSaveBankDetails = async (event) => {
    event.preventDefault();
    if (!bankHotelId) return;
    setBankSaving(true);
    try {
      await hotelierAPI.updateBankDetails({
        hotelId: bankHotelId,
        bankAccount: {
          accountHolderName: bankForm.accountHolderName.trim(),
          bankName: bankForm.bankName.trim(),
          accountNumber: bankForm.accountNumber.replace(/\s/g, ''),
          ifscCode: bankForm.ifscCode.trim().toUpperCase(),
        },
      });
      showToast('Bank settlement details saved');
      await loadHotelierData();
    } catch (err) {
      showToast(err.message || 'Failed to save bank details', 'error');
    } finally {
      setBankSaving(false);
    }
  };

  const todayIso = useMemo(() => toIsoDate(new Date()), []);

  const todayArrivals = useMemo(
    () => bookings.filter((b) => b.checkInDate === todayIso && b.status === 'CONFIRMED'),
    [bookings, todayIso]
  );

  const todayDepartures = useMemo(
    () => bookings.filter((b) => b.checkOutDate === todayIso && b.status === 'CHECKED_IN'),
    [bookings, todayIso]
  );

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return bookings.filter((b) => {
      if (bookingStatusFilter !== 'ALL' && b.status !== bookingStatusFilter) return false;
      if (!q) return true;
      return (
        (b.bookingCode || '').toLowerCase().includes(q) ||
        (b.guestName || '').toLowerCase().includes(q) ||
        (b.guestPhone || '').toLowerCase().includes(q) ||
        (b.hotelName || '').toLowerCase().includes(q)
      );
    });
  }, [bookings, bookingSearch, bookingStatusFilter]);

  const bookingCounts = useMemo(() => {
    const counts = { ALL: bookings.length, CONFIRMED: 0, CHECKED_IN: 0, COMPLETED: 0, CANCELLED: 0, NO_SHOW: 0 };
    for (const b of bookings) {
      if (counts[b.status] !== undefined) counts[b.status] += 1;
    }
    return counts;
  }, [bookings]);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f7f8fa] px-4 py-12">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-emerald-50 text-lg text-emerald-600 ring-1 ring-emerald-200">
            <i className="fa-solid fa-hotel" aria-hidden="true" />
          </span>
          <span className="mt-4 block text-xs font-semibold uppercase tracking-[0.14em] text-emerald-600">
            Partner Portal
          </span>
          <h1 className="mt-1 font-heading text-xl font-bold text-slate-900">Hotelier Console</h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            Sign in with your Hotel Partner account to manage front-desk check-ins, room inventory, QR passes, and payouts.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <PrimaryButton icon="fa-bolt" onClick={signInAsHotelier} disabled={demoBusy} className="w-full">
              {demoBusy ? 'Signing in…' : '1-Click Hotelier Demo Login'}
            </PrimaryButton>
            <GhostButton onClick={() => setIsAuthSheetOpen(true)} className="w-full">
              Sign in manually
            </GhostButton>
            <GhostButton onClick={() => switchNav('home')} className="w-full">
              Return to Hotel Factories
            </GhostButton>
          </div>
        </div>
      </div>
    );
  }

  if (!isPartner) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f7f8fa] px-4 py-12">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-amber-50 text-lg text-amber-600 ring-1 ring-amber-200">
            <i className="fa-solid fa-lock" aria-hidden="true" />
          </span>
          <span className="mt-4 block text-xs font-semibold uppercase tracking-[0.14em] text-amber-600">
            Partner Access Required
          </span>
          <h1 className="mt-1 font-heading text-xl font-bold text-slate-900">Hotel Partner Account Needed</h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            Your current account ({user.email}) is a Traveller account. Switch to the Hotelier demo account to access partner operations.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <PrimaryButton icon="fa-arrows-rotate" onClick={signInAsHotelier} disabled={demoBusy} className="w-full">
              {demoBusy ? 'Switching…' : 'Switch to Hotelier Demo'}
            </PrimaryButton>
            <GhostButton onClick={() => switchNav('home')} className="w-full">
              Return to Hotel Factories
            </GhostButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f7f8fa] pb-20 lg:pb-0">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[256px] flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-100 px-5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-slate-900 text-xs font-bold text-white">
            HF
          </span>
          <div className="min-w-0">
            <p className="truncate font-heading text-sm font-bold text-slate-900">Hotel Factories</p>
            <p className="text-[11px] font-semibold text-emerald-600">Partner Suite</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {HOTELIER_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <i className={`fa-solid ${tab.icon} w-4 text-center`} aria-hidden="true" />
                <span className="flex-1 truncate">{tab.label}</span>
                {tab.id === 'bookings' && bookingCounts.CONFIRMED > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {bookingCounts.CONFIRMED}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-3 space-y-1.5">
          <button
            type="button"
            onClick={() => switchNav('home')}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
          >
            <i className="fa-solid fa-globe w-4 text-center text-slate-400" aria-hidden="true" />
            <span>Back to Website</span>
          </button>
          <button
            type="button"
            onClick={() => {
              logout();
              switchNav('home');
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
          >
            <i className="fa-solid fa-right-from-bracket w-4 text-center" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[1100] flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]"
          />
          <div className="relative flex h-full w-72 max-w-[82vw] flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-slate-900 text-xs font-bold text-white">HF</span>
                <div>
                  <p className="font-heading text-sm font-bold text-slate-900">Partner Suite</p>
                  <p className="text-[11px] font-medium text-slate-500">{user.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {HOTELIER_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition ${
                      active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <i className={`fa-solid ${tab.icon} w-4 text-center`} aria-hidden="true" />
                    <span className="flex-1">{tab.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-100 p-3 space-y-1.5">
              {user.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    switchNav('admin');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50"
                >
                  <i className="fa-solid fa-crown w-4 text-center" aria-hidden="true" />
                  <span>Admin Control Center</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  switchNav('home');
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                <i className="fa-solid fa-globe w-4 text-center text-slate-400" aria-hidden="true" />
                <span>Back to Website</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                  switchNav('home');
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50"
              >
                <i className="fa-solid fa-right-from-bracket w-4 text-center" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="min-h-screen min-w-0 lg:pl-[256px]">
        {/* Sticky Topbar */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open menu"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 lg:hidden"
              >
                <i className="fa-solid fa-bars-staggered text-sm" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-600">Hotel Partner</p>
                <h1 className="truncate font-heading text-sm font-bold text-slate-900 sm:text-base">
                  {HOTELIER_TABS.find((t) => t.id === activeTab)?.label || 'Overview'}
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-100"
              >
                <i className="fa-solid fa-camera text-sky-600" aria-hidden="true" />
                <span className="hidden sm:inline">Scan QR</span>
              </button>
              <button
                type="button"
                onClick={() => loadHotelierData({ notify: true })}
                disabled={loading}
                aria-label="Refresh partner data"
                className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 disabled:opacity-50"
              >
                <i className={`fa-solid fa-rotate text-xs ${loading ? 'fa-spin' : ''}`} aria-hidden="true" />
              </button>
              <Avatar name={user.name} size="sm" src={user.avatar} />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
          {error && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
              <span>{error}</span>
              <GhostButton onClick={() => loadHotelierData({ notify: true })}>Retry</GhostButton>
            </div>
          )}

          {initialLoading ? (
            <LoadingState label="Loading your partner console…" />
          ) : (
            <>
              {/* OVERVIEW TAB */}
              {activeTab === 'dashboard' && (
                <div className="space-y-6">
                  <PageHeader
                    eyebrow="Partner Overview"
                    title={`Welcome back, ${user.name?.split(' ')[0] || 'Partner'}`}
                    description="Track today's arrivals, check-outs, room inventory, and net earnings across your properties."
                    actions={
                      <>
                        <GhostButton icon="fa-camera" onClick={() => setScannerOpen(true)}>
                          Scan Guest Pass
                        </GhostButton>
                        <PrimaryButton icon="fa-plus" onClick={() => setPropertyFormOpen(true)}>
                          Add Property
                        </PrimaryButton>
                      </>
                    }
                  />

                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <StatCard
                      label="Gross Sales"
                      value={formatCurrency(dashboard?.grossSales || 0, true)}
                      icon="fa-indian-rupee-sign"
                      hint={`${formatNumber(dashboard?.totalBookings || bookings.length)} bookings`}
                    />
                    <StatCard
                      label="Net Payout"
                      value={formatCurrency(dashboard?.netPayout || 0, true)}
                      icon="fa-wallet"
                      hint="After commission & TDS"
                    />
                    <StatCard
                      label="Today's Check-ins"
                      value={formatNumber(dashboard?.todayCheckIns ?? todayArrivals.length)}
                      icon="fa-right-to-bracket"
                      hint={`${todayDepartures.length} check-outs today`}
                    />
                    <StatCard
                      label="Portfolio"
                      value={`${formatNumber(dashboard?.propertiesCount ?? hotels.length)} Hotels`}
                      icon="fa-bed"
                      hint={`${formatNumber(dashboard?.roomsCount || 0)} room types`}
                    />
                  </div>

                  {/* Today's Arrivals & Departures */}
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    <Panel>
                      <PanelHeader
                        title="Today's Arrivals"
                        subtitle={`${todayArrivals.length} guest${todayArrivals.length === 1 ? '' : 's'} due to check in`}
                        icon="fa-right-to-bracket"
                      />
                      <div className="px-4 pb-5 sm:px-6">
                        {todayArrivals.length === 0 ? (
                          <EmptyState
                            icon="fa-calendar-check"
                            title="No pending arrivals today"
                            description="Confirmed bookings arriving today will appear here for 1-tap check-in."
                          />
                        ) : (
                          <div className="space-y-2.5">
                            {todayArrivals.map((b) => (
                              <div
                                key={b.id}
                                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-slate-900">{b.guestName}</p>
                                  <p className="text-xs text-slate-500">
                                    {b.bookingCode} · {b.roomName || 'Room'} · {formatCurrency(b.totalAmount)}
                                  </p>
                                </div>
                                <PrimaryButton
                                  onClick={() => handleBookingAction(b, 'checkin')}
                                  disabled={actionBusyId === `checkin-${b.id}`}
                                >
                                  {actionBusyId === `checkin-${b.id}` ? 'Checking in…' : 'Check In'}
                                </PrimaryButton>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </Panel>

                    <Panel>
                      <PanelHeader
                        title="Today's Departures"
                        subtitle={`${todayDepartures.length} guest${todayDepartures.length === 1 ? '' : 's'} checking out`}
                        icon="fa-right-from-bracket"
                      />
                      <div className="px-4 pb-5 sm:px-6">
                        {todayDepartures.length === 0 ? (
                          <EmptyState
                            icon="fa-door-open"
                            title="No departures scheduled today"
                            description="Checked-in guests scheduled to depart today will appear here."
                          />
                        ) : (
                          <div className="space-y-2.5">
                            {todayDepartures.map((b) => (
                              <div
                                key={b.id}
                                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-slate-900">{b.guestName}</p>
                                  <p className="text-xs text-slate-500">
                                    {b.bookingCode} · {b.roomName || 'Room'}
                                  </p>
                                </div>
                                <GhostButton
                                  onClick={() => handleBookingAction(b, 'checkout')}
                                  disabled={actionBusyId === `checkout-${b.id}`}
                                >
                                  {actionBusyId === `checkout-${b.id}` ? 'Updating…' : 'Check Out'}
                                </GhostButton>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </Panel>
                  </div>

                  {/* Recent Bookings */}
                  <Panel>
                    <PanelHeader
                      title="Recent Reservations"
                      subtitle="Latest bookings across your properties"
                      icon="fa-clock-rotate-left"
                      action={
                        <GhostButton onClick={() => setActiveTab('bookings')}>
                          View All Front Desk
                        </GhostButton>
                      }
                    />
                    {bookings.length === 0 ? (
                      <div className="px-4 pb-6 sm:px-6">
                        <EmptyState icon="fa-inbox" title="No bookings yet" description="New guest reservations will appear here." />
                      </div>
                    ) : (
                      <TableShell>
                        <table className="w-full min-w-[680px] text-left text-xs">
                          <thead>
                            <tr className="border-y border-slate-100 bg-slate-50/70 font-semibold uppercase tracking-wider text-slate-400">
                              <th className="px-5 py-3">Booking</th>
                              <th className="px-4 py-3">Guest</th>
                              <th className="px-4 py-3">Stay</th>
                              <th className="px-4 py-3">Status</th>
                              <th className="px-5 py-3 text-right">Net Payout</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {bookings.slice(0, 6).map((b) => {
                              const statusMeta = BOOKING_STATUS_META[b.status] || { label: b.status, tone: 'slate' };
                              return (
                                <tr
                                  key={b.id}
                                  onClick={() => setSelectedBooking(b)}
                                  className="cursor-pointer transition hover:bg-slate-50"
                                >
                                  <td className="px-5 py-3 font-semibold text-slate-900">{b.bookingCode}</td>
                                  <td className="px-4 py-3 text-slate-700">{b.guestName}</td>
                                  <td className="px-4 py-3 text-slate-500">
                                    {formatDate(b.checkInDate)} → {formatDate(b.checkOutDate)}
                                  </td>
                                  <td className="px-4 py-3">
                                    <Badge tone={statusMeta.tone} dot>{statusMeta.label}</Badge>
                                  </td>
                                  <td className="px-5 py-3 text-right font-semibold text-slate-900">
                                    {formatCurrency(b.netHotelPayout || b.totalAmount)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </TableShell>
                    )}
                  </Panel>
                </div>
              )}

              {/* FRONT DESK / BOOKINGS TAB */}
              {activeTab === 'bookings' && (
                <div className="space-y-5">
                  <PageHeader
                    eyebrow="Front Desk Operations"
                    title="Bookings & Check-In"
                    description="Verify guest QR passes, process arrivals/departures, and review payment status."
                    actions={
                      <PrimaryButton icon="fa-camera" onClick={() => setScannerOpen(true)}>
                        Scan Guest QR
                      </PrimaryButton>
                    }
                  />

                  <Panel>
                    <PanelHeader
                      title="Reservation Desk"
                      subtitle={`${filteredBookings.length} of ${bookings.length} reservations`}
                      icon="fa-bell-concierge"
                      action={
                        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
                          <SearchField
                            value={bookingSearch}
                            onChange={setBookingSearch}
                            placeholder="Search code, guest, phone…"
                            className="w-full min-w-0 sm:w-64"
                          />
                        </div>
                      }
                    />

                    <div className="border-b border-slate-100 px-4 pb-3 sm:px-6">
                      <SegmentedTabs
                        value={bookingStatusFilter}
                        onChange={setBookingStatusFilter}
                        tabs={[
                          { value: 'ALL', label: 'All', count: bookingCounts.ALL },
                          { value: 'CONFIRMED', label: 'Confirmed', count: bookingCounts.CONFIRMED },
                          { value: 'CHECKED_IN', label: 'Checked In', count: bookingCounts.CHECKED_IN },
                          { value: 'COMPLETED', label: 'Completed', count: bookingCounts.COMPLETED },
                          { value: 'CANCELLED', label: 'Cancelled', count: bookingCounts.CANCELLED },
                          { value: 'NO_SHOW', label: 'No-Show', count: bookingCounts.NO_SHOW },
                        ]}
                      />
                    </div>

                    {filteredBookings.length === 0 ? (
                      <div className="p-6">
                        <EmptyState
                          icon="fa-magnifying-glass"
                          title="No matching reservations"
                          description="Try clearing the search query or switching status filter."
                        />
                      </div>
                    ) : (
                      <TableShell>
                        <table className="w-full min-w-[820px] text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/70 font-semibold uppercase tracking-wider text-slate-400">
                              <th className="px-5 py-3">Booking</th>
                              <th className="px-4 py-3">Guest</th>
                              <th className="px-4 py-3">Dates & Room</th>
                              <th className="px-4 py-3">Payment</th>
                              <th className="px-4 py-3">Status</th>
                              <th className="px-5 py-3 text-right">Front-Desk Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredBookings.map((b) => {
                              const sMeta = BOOKING_STATUS_META[b.status] || { label: b.status, tone: 'slate' };
                              const pMeta = PAYMENT_META[b.paymentStatus] || { label: b.paymentStatus || 'Pending', tone: 'amber' };
                              return (
                                <tr
                                  key={b.id}
                                  onClick={() => setSelectedBooking(b)}
                                  className="cursor-pointer transition hover:bg-slate-50"
                                >
                                  <td className="px-5 py-3.5">
                                    <p className="font-semibold text-slate-900">{b.bookingCode}</p>
                                    <p className="text-[11px] text-slate-400">{b.hotelName}</p>
                                  </td>
                                  <td className="px-4 py-3.5">
                                    <p className="font-semibold text-slate-800">{b.guestName}</p>
                                    <p className="text-[11px] text-slate-400">{b.guestPhone || b.guestEmail}</p>
                                  </td>
                                  <td className="px-4 py-3.5">
                                    <p className="font-medium text-slate-700">
                                      {formatDate(b.checkInDate)} → {formatDate(b.checkOutDate)}
                                    </p>
                                    <p className="text-[11px] text-slate-400">
                                      {b.roomName || 'Room'} · {b.roomsCount || 1} room(s)
                                    </p>
                                  </td>
                                  <td className="px-4 py-3.5">
                                    <Badge tone={pMeta.tone}>{pMeta.label}</Badge>
                                    <p className="mt-1 text-[11px] font-semibold text-slate-700">
                                      {formatCurrency(b.totalAmount)} · {b.paymentMethod === 'PAY_AT_HOTEL' ? 'Pay at Hotel' : 'Online'}
                                    </p>
                                  </td>
                                  <td className="px-4 py-3.5">
                                    <Badge tone={sMeta.tone} dot>{sMeta.label}</Badge>
                                  </td>
                                  <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                                    <div className="flex items-center justify-end gap-1.5">
                                      {b.status === 'CONFIRMED' && (
                                        <>
                                          <PrimaryButton
                                            onClick={() => handleBookingAction(b, 'checkin')}
                                            disabled={actionBusyId === `checkin-${b.id}`}
                                            className="h-8 px-2.5"
                                          >
                                            Check In
                                          </PrimaryButton>
                                          <GhostButton
                                            onClick={() => handleBookingAction(b, 'noshow')}
                                            disabled={actionBusyId === `noshow-${b.id}`}
                                            className="h-8 px-2.5 text-rose-600"
                                          >
                                            No-Show
                                          </GhostButton>
                                        </>
                                      )}
                                      {b.status === 'CHECKED_IN' && (
                                        <PrimaryButton
                                          onClick={() => handleBookingAction(b, 'checkout')}
                                          disabled={actionBusyId === `checkout-${b.id}`}
                                          className="h-8 px-2.5"
                                        >
                                          Check Out
                                        </PrimaryButton>
                                      )}
                                      <GhostButton onClick={() => setSelectedBooking(b)} className="h-8 px-2.5">
                                        Details
                                      </GhostButton>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </TableShell>
                    )}
                  </Panel>
                </div>
              )}

              {/* PROPERTIES & ROOMS TAB */}
              {activeTab === 'properties' && (
                <div className="space-y-5">
                  <PageHeader
                    eyebrow="Inventory Management"
                    title="Properties & Rooms"
                    description="Manage your listed hotels, room categories, pricing, and Pay-at-Hotel preferences."
                    actions={
                      <PrimaryButton icon="fa-plus" onClick={() => setPropertyFormOpen(true)}>
                        Add Property
                      </PrimaryButton>
                    }
                  />

                  {hotels.length === 0 ? (
                    <EmptyState
                      icon="fa-hotel"
                      title="No properties listed yet"
                      description="Add your first hotel or resort to start receiving bookings."
                      action={
                        <PrimaryButton icon="fa-plus" onClick={() => setPropertyFormOpen(true)}>
                          Add Property
                        </PrimaryButton>
                      }
                    />
                  ) : (
                    <div className="space-y-5">
                      {hotels.map((hotel) => {
                        const vMeta = hotel.isVerified
                          ? VERIFICATION_META.APPROVED
                          : VERIFICATION_META[hotel.verificationStatus] || VERIFICATION_META.PENDING;
                        const sMeta = PROPERTY_STATUS_META[hotel.status] || PROPERTY_STATUS_META.ACTIVE;
                        const rooms = hotel.rooms || [];
                        return (
                          <Panel key={hotel.id}>
                            <PanelHeader
                              title={hotel.name}
                              subtitle={`${hotel.city}${hotel.state ? `, ${hotel.state}` : ''} · ${hotel.category || 'Hotel'} · ${hotel.commissionRate || 15}% commission`}
                              icon="fa-hotel"
                              action={
                                <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
                                  <Badge tone={vMeta.tone} dot>{vMeta.label}</Badge>
                                  <Badge tone={sMeta.tone}>{sMeta.label}</Badge>
                                  <GhostButton
                                    icon="fa-sparkles"
                                    onClick={() =>
                                      setAmenityModal({
                                        open: true,
                                        hotel,
                                        amenities: Array.isArray(hotel.amenities) ? hotel.amenities : [],
                                      })
                                    }
                                    className="h-8 px-2.5"
                                  >
                                    Amenities ({Array.isArray(hotel.amenities) ? hotel.amenities.length : 0})
                                  </GhostButton>
                                  <GhostButton
                                    onClick={() => handleTogglePayAtHotel(hotel)}
                                    className="h-8 px-2.5"
                                  >
                                    Pay at Hotel: {hotel.allowPayAtHotel === false ? 'Off' : 'On'}
                                  </GhostButton>
                                  <PrimaryButton
                                    icon="fa-plus"
                                    onClick={() => setRoomFormState({ open: true, hotel, room: null })}
                                    className="h-8 px-3"
                                  >
                                    Add Room
                                  </PrimaryButton>
                                </div>
                              }
                            />
                            <div className="border-t border-slate-100 px-4 py-4 sm:px-6">
                              {rooms.length === 0 ? (
                                <p className="text-xs text-slate-500">No room categories added yet.</p>
                              ) : (
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                                  {rooms.map((room) => (
                                    <div
                                      key={room.id}
                                      className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5"
                                    >
                                      <div>
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="min-w-0">
                                            <p className="truncate text-sm font-semibold text-slate-900">{room.name}</p>
                                            <p className="text-xs text-slate-500">
                                              {room.type} · {room.bedType || 'Standard Bed'}
                                            </p>
                                          </div>
                                          <Badge tone={room.status === 'AVAILABLE' ? 'emerald' : 'amber'}>
                                            {room.status || 'AVAILABLE'}
                                          </Badge>
                                        </div>
                                        <div className="mt-3 flex items-center gap-4 text-xs">
                                          <div>
                                            <span className="text-slate-400">Rate: </span>
                                            <span className="font-bold text-slate-900">{formatCurrency(room.basePrice)}</span>
                                          </div>
                                          <div>
                                            <span className="text-slate-400">Inventory: </span>
                                            <span className="font-bold text-slate-900">{room.totalInventory} rooms</span>
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-2 border-t border-slate-200/70 pt-2.5">
                                        <GhostButton
                                          onClick={() => setRoomFormState({ open: true, hotel, room })}
                                          className="h-8 flex-1"
                                        >
                                          Edit Room
                                        </GhostButton>
                                        <GhostButton
                                          onClick={() => handleDeleteRoom(room)}
                                          className="h-8 px-2.5 text-rose-600"
                                          aria-label={`Delete ${room.name}`}
                                        >
                                          <i className="fa-solid fa-trash" aria-hidden="true" />
                                        </GhostButton>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </Panel>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* INVENTORY CALENDAR TAB */}
              {activeTab === 'calendar' && (
                <div className="space-y-5">
                  <PageHeader
                    eyebrow="Availability"
                    title="Inventory Calendar"
                    description="Live room-by-room availability and nightly rates for upcoming dates."
                  />

                  <Panel>
                    <PanelHeader
                      title="Room Availability Matrix"
                      subtitle="Real-time inventory count per room category"
                      icon="fa-calendar-days"
                      action={
                        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
                          <FilterSelect
                            value={calendarHotelId}
                            onChange={setCalendarHotelId}
                            ariaLabel="Select property"
                            options={hotels.map((h) => ({ value: h.id, label: h.name }))}
                          />
                          <FilterSelect
                            value={String(calendarDays)}
                            onChange={(v) => setCalendarDays(Number(v))}
                            ariaLabel="Select range"
                            options={[
                              { value: '7', label: 'Next 7 days' },
                              { value: '14', label: 'Next 14 days' },
                            ]}
                          />
                        </div>
                      }
                    />
                    {calendarLoading ? (
                      <div className="p-6">
                        <LoadingState label="Loading inventory calendar…" />
                      </div>
                    ) : calendarData.length === 0 ? (
                      <div className="p-6">
                        <EmptyState
                          icon="fa-calendar-xmark"
                          title="No calendar data"
                          description="Add rooms to your property to view daily availability."
                        />
                      </div>
                    ) : (
                      <TableShell>
                        <table className="w-full min-w-[700px] text-left text-xs">
                          <thead>
                            <tr className="border-y border-slate-100 bg-slate-50/70 font-semibold text-slate-500">
                              <th className="px-5 py-3">Room Category</th>
                              {(calendarData[0]?.calendar || []).map((slot) => (
                                <th key={slot.date} className="px-3 py-3 text-center">
                                  {formatDate(slot.date)}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {calendarData.map((row) => (
                              <tr key={row.roomId}>
                                <td className="px-5 py-3">
                                  <p className="font-semibold text-slate-900">{row.roomName}</p>
                                  <p className="text-[11px] text-slate-400">{row.roomType}</p>
                                </td>
                                {(row.calendar || []).map((slot) => {
                                  const low = slot.available <= 1;
                                  return (
                                    <td key={slot.date} className="px-3 py-3 text-center">
                                      <span
                                        className={`inline-block rounded px-2 py-0.5 text-[11px] font-bold ${
                                          slot.available === 0
                                            ? 'bg-rose-50 text-rose-700'
                                            : low
                                            ? 'bg-amber-50 text-amber-700'
                                            : 'bg-emerald-50 text-emerald-700'
                                        }`}
                                      >
                                        {slot.available}/{slot.total}
                                      </span>
                                      <p className="mt-1 text-[10px] text-slate-400">{formatCurrency(slot.price)}</p>
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </TableShell>
                    )}
                  </Panel>
                </div>
              )}

              {/* PAYOUTS & BANK TAB */}
              {activeTab === 'payouts' && (
                <div className="space-y-5">
                  <PageHeader
                    eyebrow="Partner Finance"
                    title="Payouts & Bank Details"
                    description="Monitor settled and pending payouts and configure your bank settlement account."
                  />

                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <StatCard
                      label="Gross Revenue"
                      value={formatCurrency(ledger?.summary?.grossRevenue || 0, true)}
                      icon="fa-chart-line"
                    />
                    <StatCard
                      label="Net Earned"
                      value={formatCurrency(ledger?.summary?.netPayoutEarned || 0, true)}
                      icon="fa-indian-rupee-sign"
                    />
                    <StatCard
                      label="Pending Payout"
                      value={formatCurrency(ledger?.summary?.pendingPayoutAmount || 0, true)}
                      icon="fa-hourglass-half"
                    />
                    <StatCard
                      label="Settled"
                      value={formatCurrency(ledger?.summary?.settledPayoutAmount || 0, true)}
                      icon="fa-circle-check"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    <Panel>
                      <PanelHeader
                        title="Settlement Bank Account"
                        subtitle="Payouts are remitted to this verified bank account"
                        icon="fa-building-columns"
                        action={
                          hotels.length > 1 ? (
                            <FilterSelect
                              value={bankHotelId}
                              onChange={setBankHotelId}
                              ariaLabel="Select property for bank account"
                              options={hotels.map((h) => ({ value: h.id, label: h.name }))}
                            />
                          ) : null
                        }
                      />
                      <form onSubmit={handleSaveBankDetails} className="space-y-4 px-4 pb-5 sm:px-6">
                        <Field label="Account Holder Name" htmlFor="bank-holder">
                          <TextInput
                            id="bank-holder"
                            value={bankForm.accountHolderName}
                            onChange={(e) => setBankForm((f) => ({ ...f, accountHolderName: e.target.value }))}
                            placeholder="e.g., Mewar Heritage Hospitality Pvt Ltd"
                            required
                          />
                        </Field>
                        <Field label="Bank Name" htmlFor="bank-name">
                          <TextInput
                            id="bank-name"
                            value={bankForm.bankName}
                            onChange={(e) => setBankForm((f) => ({ ...f, bankName: e.target.value }))}
                            placeholder="e.g., HDFC Bank"
                          />
                        </Field>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <Field label="Account Number" htmlFor="bank-account" hint="9–18 digits">
                            <TextInput
                              id="bank-account"
                              value={bankForm.accountNumber}
                              onChange={(e) => setBankForm((f) => ({ ...f, accountNumber: e.target.value }))}
                              placeholder="50200012345678"
                              required
                            />
                          </Field>
                          <Field label="IFSC Code" htmlFor="bank-ifsc" hint="11-character IFSC">
                            <TextInput
                              id="bank-ifsc"
                              value={bankForm.ifscCode}
                              onChange={(e) => setBankForm((f) => ({ ...f, ifscCode: e.target.value.toUpperCase() }))}
                              placeholder="HDFC0001234"
                              required
                            />
                          </Field>
                        </div>
                        <PrimaryButton type="submit" disabled={bankSaving || !bankHotelId}>
                          {bankSaving ? 'Saving…' : 'Save Bank Details'}
                        </PrimaryButton>
                      </form>
                    </Panel>

                    <Panel>
                      <PanelHeader
                        title="Payout History"
                        subtitle="Completed and queued settlements"
                        icon="fa-receipt"
                      />
                      <div className="px-4 pb-5 sm:px-6">
                        {(ledger?.payoutHistory || []).length === 0 ? (
                          <EmptyState
                            icon="fa-wallet"
                            title="No payouts settled yet"
                            description="Once admin processes your pending balance, payout receipts will appear here."
                          />
                        ) : (
                          <div className="space-y-2.5">
                            {ledger.payoutHistory.map((p) => (
                              <div
                                key={p.id}
                                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900">{p.reference || p.id}</p>
                                  <p className="text-[11px] text-slate-400">{formatDateTime(p.createdAt || p.settledAt)}</p>
                                </div>
                                <div className="text-right">
                                  <p className="font-bold text-slate-900">{formatCurrency(p.amount)}</p>
                                  <Badge tone="emerald">{p.status || 'SETTLED'}</Badge>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </Panel>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (PWA friendly) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-slate-200 bg-white/95 px-2 backdrop-blur-md lg:hidden">
        {HOTELIER_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-1 flex-col items-center justify-center gap-1 py-1 text-[10px] font-semibold transition ${
                active ? 'text-slate-900' : 'text-slate-400'
              }`}
            >
              <i className={`fa-solid ${tab.icon} text-sm ${active ? 'text-emerald-600' : ''}`} aria-hidden="true" />
              <span className="truncate">{tab.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>

      {/* Booking Details Drawer */}
      <Drawer
        open={Boolean(selectedBooking)}
        onClose={() => setSelectedBooking(null)}
        title={selectedBooking ? `Reservation ${selectedBooking.bookingCode}` : ''}
        subtitle={selectedBooking?.hotelName}
        footer={
          selectedBooking && (
            <div className="flex flex-wrap justify-end gap-2">
              {selectedBooking.status === 'CONFIRMED' && (
                <>
                  <GhostButton
                    onClick={() => handleBookingAction(selectedBooking, 'noshow')}
                    disabled={actionBusyId === `noshow-${selectedBooking.id}`}
                    className="text-rose-600"
                  >
                    Mark No-Show
                  </GhostButton>
                  <PrimaryButton
                    onClick={() => handleBookingAction(selectedBooking, 'checkin')}
                    disabled={actionBusyId === `checkin-${selectedBooking.id}`}
                  >
                    Check In Guest
                  </PrimaryButton>
                </>
              )}
              {selectedBooking.status === 'CHECKED_IN' && (
                <PrimaryButton
                  onClick={() => handleBookingAction(selectedBooking, 'checkout')}
                  disabled={actionBusyId === `checkout-${selectedBooking.id}`}
                >
                  Check Out Guest
                </PrimaryButton>
              )}
            </div>
          )
        }
      >
        {selectedBooking && (
          <div className="space-y-4">
            <Panel className="p-4">
              <DetailRow label="Guest Name" value={selectedBooking.guestName} strong />
              <DetailRow label="Phone" value={selectedBooking.guestPhone || '—'} />
              <DetailRow label="Email" value={selectedBooking.guestEmail || '—'} />
              <DetailRow label="Room" value={`${selectedBooking.roomName || 'Room'} × ${selectedBooking.roomsCount || 1}`} />
              <DetailRow label="Check-in" value={formatDate(selectedBooking.checkInDate)} />
              <DetailRow label="Check-out" value={formatDate(selectedBooking.checkOutDate)} />
            </Panel>
            <Panel className="p-4">
              <DetailRow label="Total Booking Amount" value={formatCurrency(selectedBooking.totalAmount)} strong />
              <DetailRow label="Net Hotel Payout" value={formatCurrency(selectedBooking.netHotelPayout || 0)} />
              <DetailRow
                label="Payment Method"
                value={selectedBooking.paymentMethod === 'PAY_AT_HOTEL' ? 'Pay at Hotel' : 'Paid Online'}
              />
              <DetailRow label="Payment Status" value={selectedBooking.paymentStatus || 'PENDING'} />
              {selectedBooking.specialRequests && (
                <DetailRow label="Special Requests" value={selectedBooking.specialRequests} />
              )}
            </Panel>
          </div>
        )}
      </Drawer>

      {/* Modals */}
      <PropertyForm
        open={propertyFormOpen}
        onClose={() => setPropertyFormOpen(false)}
        onSubmit={handleCreateProperty}
        busy={formBusy}
      />

      <RoomForm
        open={roomFormState.open}
        onClose={() => setRoomFormState({ open: false, hotel: null, room: null })}
        hotel={roomFormState.hotel}
        room={roomFormState.room}
        onSubmit={handleSaveRoom}
        busy={formBusy}
      />

      <AdminQRScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanSuccess={handleScanPass}
      />

      <Modal
        open={amenityModal.open}
        onClose={() => setAmenityModal({ open: false, hotel: null, amenities: [] })}
        title={amenityModal.hotel ? `Amenities · ${amenityModal.hotel.name}` : 'Edit Amenities'}
        subtitle="Select amenities with icons or add custom facilities"
        size="max-w-2xl"
        footer={
          <div className="flex justify-end gap-2">
            <GhostButton
              onClick={() => setAmenityModal({ open: false, hotel: null, amenities: [] })}
              disabled={formBusy}
            >
              Cancel
            </GhostButton>
            <PrimaryButton onClick={handleSaveAmenities} disabled={formBusy}>
              {formBusy ? 'Saving…' : 'Save Amenities'}
            </PrimaryButton>
          </div>
        }
      >
        <AmenitySelector
          selected={amenityModal.amenities}
          onChange={(nextAmenities) => setAmenityModal((prev) => ({ ...prev, amenities: nextAmenities }))}
        />
      </Modal>
    </div>
  );
}
