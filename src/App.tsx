import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowLeftRight,
  Bell,
  CalendarCheck2,
  CalendarClock,
  Check,
  ChevronDown,
  Clock,
  DollarSign,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Package,
  Plus,
  Search,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { BookingModal } from './components/BookingModal';
import { BookingQuickViewDrawer } from './components/BookingQuickViewDrawer';
import { BookingsTable } from './components/BookingsTable';
import { ChargesCalendarView } from './components/ChargesCalendarView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FoodInventorySidebar } from './components/FoodInventorySidebar';
import { FoodItemModal } from './components/FoodItemModal';
import { FoodSalesView } from './components/FoodSalesView';
import { HistoryView } from './components/HistoryView';
import { KpiCard } from './components/KpiCard';
import { ReportsView } from './components/ReportsView';
import { RoomCard } from './components/RoomCard';
import { RoomDrawer } from './components/RoomDrawer';
import { RoomFormModal } from './components/RoomFormModal';
import { SellFoodModal } from './components/SellFoodModal';
import { SheetsBackupView } from './components/SheetsBackupView';
import { SidebarNav } from './components/SidebarNav';
import { SignInScreen } from './components/SignInScreen';
import { StaffDutyView } from './components/StaffDutyView';
import { StaffPortal } from './components/StaffPortal';
import {
  clearSheetsSyncConfig,
  logAuditEvent,
  markSheetsSyncPending,
  saveSheetsSyncConfig,
  setAuditActorRoleHint,
} from './lib/auditService';
import {
  adjustFoodStock,
  approvePendingBooking,
  closeBooking,
  createBooking,
  createEightDefaultRooms,
  createFoodItem,
  createRoom,
  deleteFoodItem,
  deleteRoom,
  ensureHeadAdminRecord,
  markRoomAvailable,
  recordFoodSale,
  seedSampleEstablishmentData,
  setRoomMaintenance,
  toggleBookingSeniorPwdDiscount,
  updateActiveBooking,
  updateFoodItem,
  updateRoomDetails,
} from './lib/dataService';
import { deleteDutyShift, saveDutyShift } from './lib/dutyService';
import {
  auth,
  clearSheetsAccessToken,
  db,
  formatFriendlyAuthError,
  getSheetsAccessToken,
  googleProvider,
  handleFirestoreError,
  OperationType,
  setSheetsAccessToken,
  testConnection,
} from './lib/firebase';
import {
  BackupTabInspection,
  createBackupSpreadsheet,
  fetchServerSyncStatus,
  filterCrmDataByTimeFrame,
  inspectSpreadsheetBackup,
  ServerRelayStatus,
  SheetsAuthError,
  syncCrmToSpreadsheet,
  TimeFrameSelection,
  triggerServerSheetsSync,
} from './lib/googleSheetsService';
import { formatCurrency, formatShortDate, initials, shortBookingCode } from './lib/format';
import {
  CustomSessionUser,
  DutyStateResponse,
  fetchDutyState,
} from './lib/staffAuthApi';
import {
  AdminView,
  AuditLogRecord,
  BookingRecord,
  DutyShiftRecord,
  FoodItemFormInput,
  FoodItemRecord,
  FoodOrderRecord,
  RoomFormInput,
  RoomRecord,
  RoomStatus,
  SheetsSyncConfig,
} from './types/models';

function BookifyConsole() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [isHeadAdmin, setIsHeadAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  // Strictly in-memory custom session token (never stored in localStorage/sessionStorage)
  const [customToken, setCustomToken] = useState<string | null>(null);
  const [customUser, setCustomUser] = useState<CustomSessionUser | null>(null);
  const [serverDutyState, setServerDutyState] = useState<DutyStateResponse | null>(null);

  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [foodItems, setFoodItems] = useState<FoodItemRecord[]>([]);
  const [foodOrders, setFoodOrders] = useState<FoodOrderRecord[]>([]);
  const [dutyShifts, setDutyShifts] = useState<DutyShiftRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [loadingAuditLogs, setLoadingAuditLogs] = useState(false);
  const [sheetsConfig, setSheetsConfig] = useState<SheetsSyncConfig | null>(null);
  const [hasSheetsToken, setHasSheetsToken] = useState(false);
  const [isSyncingSheets, setIsSyncingSheets] = useState(false);
  const [sheetsSyncError, setSheetsSyncError] = useState<string | null>(null);
  const [lastLocalSyncTime, setLastLocalSyncTime] = useState<string | null>(null);
  const [serverRelayStatus, setServerRelayStatus] = useState<ServerRelayStatus>({
    serverRelayReady: false,
    mode: 'single_admin_oauth',
  });
  const [loadingData, setLoadingData] = useState(true);

  const baselineSignatureRef = useRef<string | null>(null);
  const autoSyncTimerRef = useRef<number | null>(null);
  const autoSyncPausedRef = useRef(false);
  const isSyncingRef = useRef(false);
  const lastPendingFlushedRef = useRef<string | null>(null);

  const [activeView, setActiveView] = useState<AdminView>('bookings');
  const [paymentsTab, setPaymentsTab] = useState<'charges' | 'catalog'>('charges');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return window.localStorage.getItem('bookify-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [globalSearch, setGlobalSearch] = useState('');
  const [roomStatusFilter, setRoomStatusFilter] = useState<'all' | RoomStatus>('all');
  const [floorFilter, setFloorFilter] = useState<'all' | number>('all');

  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [foodSidebarOpen, setFoodSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);

  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [roomFormOpen, setRoomFormOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<RoomRecord | null>(null);
  const [foodFormOpen, setFoodFormOpen] = useState(false);
  const [editingFood, setEditingFood] = useState<FoodItemRecord | null>(null);
  const [sellModalOpen, setSellModalOpen] = useState(false);
  const [sellItemPreset, setSellItemPreset] = useState<FoodItemRecord | null>(null);
  const [sellBookingPreset, setSellBookingPreset] = useState<BookingRecord | null>(null);
  const [seeding, setSeeding] = useState(false);
  const autoSeedCheckedRef = useRef(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem('bookify-theme', theme);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [theme]);

  function notify(text: string, kind: 'success' | 'error' = 'success') {
    setToast({ kind, text });
  }

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    void testConnection();
    void fetchServerSyncStatus().then(setServerRelayStatus);
  }, []);

  const getDutyAuthToken = useCallback(async (): Promise<string | null> => {
    if (customToken) return customToken;
    if (auth.currentUser) {
      return auth.currentUser.getIdToken();
    }
    return null;
  }, [customToken]);

  const refreshServerDutyState = useCallback(async () => {
    try {
      const token = await getDutyAuthToken();
      if (!token) {
        setServerDutyState(null);
        return;
      }
      const data = await fetchDutyState(token);
      setServerDutyState(data);
    } catch (err) {
      console.warn('Unable to load server duty state:', err);
    }
  }, [getDutyAuthToken]);

  useEffect(() => {
    if (customToken && customUser?.role === 'head_admin') {
      void refreshServerDutyState();
    } else if (authReady && user && isAdminUser && activeView === 'duty') {
      void refreshServerDutyState();
    } else if (authReady && user && isHeadAdmin && !serverDutyState) {
      void refreshServerDutyState();
    }
  }, [
    customToken,
    customUser?.role,
    authReady,
    user,
    isAdminUser,
    isHeadAdmin,
    activeView,
    serverDutyState,
    refreshServerDutyState,
  ]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (current) => {
      setUser(current);
      setAuthError(null);
      if (!current) {
        clearSheetsAccessToken();
        setHasSheetsToken(false);
        setAuditActorRoleHint(null);
        setIsAdminUser(false);
        setIsHeadAdmin(false);
        setRooms([]);
        setBookings([]);
        setFoodItems([]);
        setFoodOrders([]);
        setDutyShifts([]);
        setAuditLogs([]);
        setSheetsConfig(null);
        baselineSignatureRef.current = null;
        setLoadingData(false);
        setAuthReady(true);
        return;
      }

      const recordSessionLogin = (role: 'head_admin' | 'staff') => {
        setAuditActorRoleHint(role);
        const key = `bookify-login-logged-${current.uid}`;
        try {
          if (!window.sessionStorage.getItem(key)) {
            window.sessionStorage.setItem(key, '1');
            void logAuditEvent({
              actorRole: role,
              eventType: 'login',
              entityType: 'auth',
              entityId: current.uid,
              entityLabel: current.email ?? 'Account',
              summary: `Signed in to Bookify Admin (${current.email ?? 'unknown email'})`,
            });
          }
        } catch {
          // ignore sessionStorage restrictions
        }
      };

      if (!current.emailVerified) {
        setIsAdminUser(false);
        setIsHeadAdmin(false);
        setAuthReady(true);
        return;
      }

      let foundAdminDoc = false;
      let isDocHeadAdmin = false;
      try {
        const adminSnap = await getDoc(doc(db, 'admins', current.uid));
        if (adminSnap.exists()) {
          foundAdminDoc = true;
          isDocHeadAdmin = adminSnap.data()?.role === 'admin';
        }
      } catch {
        // Continue to server-side role verification fallback
      }

      let isEnvHeadAdmin = false;
      if (!isDocHeadAdmin) {
        try {
          const idToken = await current.getIdToken();
          const roleRes = await fetch('/api/auth/role', {
            headers: { Authorization: `Bearer ${idToken}` },
          });
          if (roleRes.ok) {
            const roleData = (await roleRes.json()) as { isEnvHeadAdmin?: boolean };
            isEnvHeadAdmin = Boolean(roleData.isEnvHeadAdmin);
          }
        } catch {
          isEnvHeadAdmin = false;
        }
      }

      if (isDocHeadAdmin || isEnvHeadAdmin) {
        setIsAdminUser(true);
        setIsHeadAdmin(true);
        recordSessionLogin('head_admin');
        if (isEnvHeadAdmin && !isDocHeadAdmin && current.email) {
          void ensureHeadAdminRecord(current.email);
        }
      } else if (foundAdminDoc) {
        setIsAdminUser(true);
        setIsHeadAdmin(false);
        recordSessionLogin('staff');
      } else {
        setIsAdminUser(false);
        setIsHeadAdmin(false);
      }
      setAuthReady(true);
    });

    return unsubscribe;
  }, []);

  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid || !isAdminUser) return;
    setLoadingData(true);

    let loaded = 0;
    const done = () => {
      loaded += 1;
      if (loaded >= 3) setLoadingData(false);
    };

    const unsubRooms = onSnapshot(
      query(
        collection(db, 'rooms'),
        where('status', 'in', ['available', 'booked', 'maintenance']),
        limit(100)
      ),
      (snap) => {
        const list: RoomRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RoomRecord, 'id'>),
        }));
        list.sort((a, b) =>
          a.floor !== b.floor
            ? a.floor - b.floor
            : a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true })
        );
        setRooms(list);
        done();
      },
      (error) => {
        setLoadingData(false);
        handleFirestoreError(error, OperationType.LIST, 'rooms');
      }
    );

    const unsubBookings = onSnapshot(
      query(
        collection(db, 'bookings'),
        where('status', 'in', ['pending', 'active', 'checked_out', 'cancelled']),
        limit(150)
      ),
      (snap) => {
        const list: BookingRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<BookingRecord, 'id'>),
        }));
        setBookings(list);
        done();
      },
      (error) => {
        setLoadingData(false);
        handleFirestoreError(error, OperationType.LIST, 'bookings');
      }
    );

    const unsubFoods = onSnapshot(
      query(
        collection(db, 'foodItems'),
        where('category', 'in', ['Snacks', 'Drinks']),
        limit(150)
      ),
      (snap) => {
        const list: FoodItemRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FoodItemRecord, 'id'>),
        }));
        list.sort((a, b) => a.name.localeCompare(b.name));
        setFoodItems(list);
        done();
      },
      (error) => {
        setLoadingData(false);
        handleFirestoreError(error, OperationType.LIST, 'foodItems');
      }
    );

    const unsubOrders = onSnapshot(
      query(
        collection(db, 'foodOrders'),
        where('chargeType', 'in', ['room', 'counter']),
        limit(150)
      ),
      (snap) => {
        const list: FoodOrderRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FoodOrderRecord, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setFoodOrders(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'foodOrders');
      }
    );

    const unsubDuty = onSnapshot(
      query(
        collection(db, 'dutyShifts'),
        where('dayFrontDeskStatus', 'in', ['scheduled', 'on_duty', 'completed', 'absent', 'off']),
        limit(400)
      ),
      (snap) => {
        const list: DutyShiftRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DutyShiftRecord, 'id'>),
        }));
        list.sort((a, b) => b.date.localeCompare(a.date));
        setDutyShifts(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'dutyShifts');
      }
    );

    return () => {
      unsubRooms();
      unsubBookings();
      unsubFoods();
      unsubOrders();
      unsubDuty();
    };
  }, [authReady, uid, isAdminUser]);

  // Head Admin-only listener for immutable login & CRM edit history
  useEffect(() => {
    if (!authReady || !uid || !isHeadAdmin) {
      setAuditLogs([]);
      setLoadingAuditLogs(false);
      return;
    }
    setLoadingAuditLogs(true);
    const unsubLogs = onSnapshot(
      query(
        collection(db, 'auditLogs'),
        where('eventType', 'in', [
          'login',
          'logout',
          'create',
          'update',
          'delete',
          'status_change',
          'discount',
          'sale',
          'sync',
          'setup',
        ]),
        limit(250)
      ),
      (snap) => {
        const list: AuditLogRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AuditLogRecord, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setAuditLogs(list);
        setLoadingAuditLogs(false);
      },
      (error) => {
        setLoadingAuditLogs(false);
        console.warn('Audit log listener unavailable:', error);
      }
    );
    return unsubLogs;
  }, [authReady, uid, isHeadAdmin]);

  // Listener for linked Google Sheets backup config
  useEffect(() => {
    if (!authReady || !uid || !isAdminUser) {
      setSheetsConfig(null);
      return;
    }
    const unsubSheets = onSnapshot(
      doc(db, 'settings', 'sheetsSync'),
      (snap) => {
        if (snap.exists()) {
          setSheetsConfig(snap.data() as SheetsSyncConfig);
        } else {
          setSheetsConfig(null);
        }
      },
      (err) => {
        console.warn('Sheets sync settings listener unavailable:', err);
      }
    );
    return unsubSheets;
  }, [authReady, uid, isAdminUser]);

  const liveDataPayload = useMemo(
    () => ({ rooms, bookings, foodItems, foodOrders, auditLogs }),
    [rooms, bookings, foodItems, foodOrders, auditLogs]
  );

  // Exclude 'sync' audit entries from change signature so auto-sync never loops on itself
  const crmChangeSignature = useMemo(() => {
    const rMax = rooms.reduce((m, r) => Math.max(m, r.updatedAt?.toMillis() ?? 0), 0);
    const bMax = bookings.reduce((m, b) => Math.max(m, b.updatedAt?.toMillis() ?? 0), 0);
    const fMax = foodItems.reduce((m, f) => Math.max(m, f.updatedAt?.toMillis() ?? 0), 0);
    const oMax = foodOrders.reduce((m, o) => Math.max(m, o.createdAt?.toMillis() ?? 0), 0);
    const nonSyncLogs = auditLogs.filter((l) => l.eventType !== 'sync');
    const lMax = nonSyncLogs.reduce((m, l) => Math.max(m, l.createdAt?.toMillis() ?? 0), 0);
    return `${rooms.length}:${rMax}|${bookings.length}:${bMax}|${foodItems.length}:${fMax}|${foodOrders.length}:${oMax}|${nonSyncLogs.length}:${lMax}`;
  }, [rooms, bookings, foodItems, foodOrders, auditLogs]);

  // Debounced single-account sync whenever ANY user (Head Admin or Staff) changes CRM data
  useEffect(() => {
    if (loadingData || !isAdminUser) return;
    if (baselineSignatureRef.current === null) {
      baselineSignatureRef.current = crmChangeSignature;
      return;
    }
    if (baselineSignatureRef.current === crmChangeSignature) return;
    baselineSignatureRef.current = crmChangeSignature;

    const canServerRelay = serverRelayStatus.serverRelayReady;
    const canAdminOAuthSync =
      isHeadAdmin &&
      Boolean(sheetsConfig?.autoSync) &&
      Boolean(sheetsConfig?.spreadsheetId) &&
      hasSheetsToken &&
      !autoSyncPausedRef.current;

    if (!canServerRelay && !canAdminOAuthSync) {
      // Queue staff/offline changes so the single connected Head Admin account picks them up
      if (sheetsConfig?.spreadsheetId) {
        void markSheetsSyncPending('Recent CRM change awaiting spreadsheet sync');
      }
      return;
    }

    if (autoSyncTimerRef.current) {
      window.clearTimeout(autoSyncTimerRef.current);
    }

    autoSyncTimerRef.current = window.setTimeout(() => {
      if (isSyncingRef.current) return;
      isSyncingRef.current = true;
      setIsSyncingSheets(true);
      setSheetsSyncError(null);
      void (async () => {
        try {
          if (canServerRelay && auth.currentUser) {
            const idToken = await auth.currentUser.getIdToken();
            const result = await triggerServerSheetsSync(
              idToken,
              liveDataPayload,
              'All time to present'
            );
            if (result.synced) {
              setLastLocalSyncTime(new Date().toLocaleTimeString());
              if (isHeadAdmin && sheetsConfig?.spreadsheetId) {
                await saveSheetsSyncConfig({
                  spreadsheetId: sheetsConfig.spreadsheetId,
                  spreadsheetTitle: sheetsConfig.spreadsheetTitle,
                  spreadsheetUrl: sheetsConfig.spreadsheetUrl,
                  autoSync: sheetsConfig.autoSync,
                  lastSyncedBy: user?.email ?? 'Server Relay',
                  lastSyncSummary: `Server relay auto-sync (${liveDataPayload.rooms.length} rooms, ${liveDataPayload.bookings.length} bookings, ${liveDataPayload.foodOrders.length} sales)`,
                  markSyncedNow: true,
                  clearPending: true,
                });
              }
              return;
            }
          }

          const token = getSheetsAccessToken();
          if (!token || !sheetsConfig?.spreadsheetId || !isHeadAdmin) {
            if (sheetsConfig?.spreadsheetId) {
              await markSheetsSyncPending('Recent CRM change awaiting spreadsheet sync');
            }
            return;
          }

          const { metadata, summary } = await syncCrmToSpreadsheet(
            sheetsConfig.spreadsheetId,
            liveDataPayload,
            token,
            'All time to present'
          );
          await saveSheetsSyncConfig({
            spreadsheetId: metadata.spreadsheetId,
            spreadsheetTitle: metadata.title,
            spreadsheetUrl: metadata.spreadsheetUrl,
            autoSync: true,
            lastSyncedBy: user?.email ?? 'Head Admin',
            lastSyncSummary: `Auto-sync: ${summary}`,
            markSyncedNow: true,
            clearPending: true,
          });
          setLastLocalSyncTime(new Date().toLocaleTimeString());
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            clearSheetsAccessToken();
            setHasSheetsToken(false);
            autoSyncPausedRef.current = true;
            setSheetsSyncError(err.message);
          } else {
            setSheetsSyncError(
              err instanceof Error ? err.message : 'Auto-sync to Google Sheets failed.'
            );
          }
        } finally {
          isSyncingRef.current = false;
          setIsSyncingSheets(false);
        }
      })();
    }, 2500);

    return () => {
      if (autoSyncTimerRef.current) {
        window.clearTimeout(autoSyncTimerRef.current);
      }
    };
  }, [
    crmChangeSignature,
    loadingData,
    isAdminUser,
    isHeadAdmin,
    sheetsConfig,
    hasSheetsToken,
    serverRelayStatus.serverRelayReady,
    liveDataPayload,
    user?.email,
  ]);

  // Auto-flush queued staff changes once the single Head Admin Google account connects
  useEffect(() => {
    if (
      loadingData ||
      !isHeadAdmin ||
      !hasSheetsToken ||
      !sheetsConfig?.pendingSync ||
      !sheetsConfig.spreadsheetId ||
      autoSyncPausedRef.current ||
      isSyncingRef.current
    ) {
      return;
    }
    const pendingKey = String(sheetsConfig.pendingSyncAt?.toMillis() ?? 'pending');
    if (lastPendingFlushedRef.current === pendingKey) return;
    lastPendingFlushedRef.current = pendingKey;

    const token = getSheetsAccessToken();
    if (!token) return;

    isSyncingRef.current = true;
    setIsSyncingSheets(true);
    setSheetsSyncError(null);
    void (async () => {
      try {
        const { metadata, summary } = await syncCrmToSpreadsheet(
          sheetsConfig.spreadsheetId,
          liveDataPayload,
          token,
          'All time to present'
        );
        await saveSheetsSyncConfig({
          spreadsheetId: metadata.spreadsheetId,
          spreadsheetTitle: metadata.title,
          spreadsheetUrl: metadata.spreadsheetUrl,
          autoSync: sheetsConfig.autoSync,
          lastSyncedBy: user?.email ?? 'Head Admin',
          lastSyncSummary: `Flushed staff changes: ${summary}`,
          markSyncedNow: true,
          clearPending: true,
        });
        setLastLocalSyncTime(new Date().toLocaleTimeString());
        notify('Synced pending staff changes to Google Sheets.');
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearSheetsAccessToken();
          setHasSheetsToken(false);
          autoSyncPausedRef.current = true;
          setSheetsSyncError(err.message);
        } else {
          setSheetsSyncError(
            err instanceof Error ? err.message : 'Unable to flush pending staff changes.'
          );
        }
      } finally {
        isSyncingRef.current = false;
        setIsSyncingSheets(false);
      }
    })();
  }, [loadingData, isHeadAdmin, hasSheetsToken, sheetsConfig, liveDataPayload, user?.email]);

  // One-time bootstrap check: when Head Admin opens an empty establishment DB before bootstrap ran
  useEffect(() => {
    if (!authReady || !isHeadAdmin || loadingData || autoSeedCheckedRef.current) return;
    if (rooms.length > 0) {
      autoSeedCheckedRef.current = true;
      return;
    }
    autoSeedCheckedRef.current = true;
    void (async () => {
      try {
        const metaSnap = await getDoc(doc(db, 'meta', 'bootstrap'));
        if (!metaSnap.exists()) {
          setSeeding(true);
          await seedSampleEstablishmentData();
          notify('Created 8 rooms, sample bookings, and snacks & drinks inventory.');
        }
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Unable to auto-create the 8 default rooms.',
          'error'
        );
      } finally {
        setSeeding(false);
      }
    })();
  }, [authReady, isHeadAdmin, loadingData, rooms.length]);

  const activeBookings = useMemo(
    () => bookings.filter((b) => b.status === 'active'),
    [bookings]
  );

  const bookingById = useMemo(() => {
    const map = new Map<string, BookingRecord>();
    for (const b of bookings) map.set(b.id, b);
    return map;
  }, [bookings]);

  const availableRooms = useMemo(
    () => rooms.filter((r) => r.status === 'available'),
    [rooms]
  );

  const floors = useMemo(
    () => Array.from(new Set(rooms.map((r) => r.floor))).sort((a, b) => a - b),
    [rooms]
  );

  const filteredRooms = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return rooms.filter((r) => {
      if (roomStatusFilter !== 'all' && r.status !== roomStatusFilter) return false;
      if (floorFilter !== 'all' && r.floor !== floorFilter) return false;
      if (!q) return true;
      return (
        r.roomNumber.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.roomType.toLowerCase().includes(q) ||
        r.currentGuestName.toLowerCase().includes(q)
      );
    });
  }, [rooms, roomStatusFilter, floorFilter, globalSearch]);

  const roomsByFloor = useMemo(() => {
    const groups = new Map<number, RoomRecord[]>();
    for (const r of filteredRooms) {
      const arr = groups.get(r.floor) ?? [];
      arr.push(r);
      groups.set(r.floor, arr);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
  }, [filteredRooms]);

  const selectedBooking = selectedBookingId ? bookingById.get(selectedBookingId) ?? null : null;
  const selectedRoom = selectedRoomId ? rooms.find((r) => r.id === selectedRoomId) ?? null : null;
  const selectedRoomActiveBooking = selectedRoom?.activeBookingId
    ? bookingById.get(selectedRoom.activeBookingId)
    : undefined;
  const selectedRoomFoodOrders = useMemo(
    () =>
      selectedRoomActiveBooking
        ? foodOrders.filter((o) => o.bookingId === selectedRoomActiveBooking.id)
        : [],
    [foodOrders, selectedRoomActiveBooking]
  );

  const metrics = useMemo(() => {
    const pending = bookings.filter((b) => b.status === 'pending').length;
    const confirmed = bookings.filter((b) => b.status === 'active').length;
    const maintenance = rooms.filter((r) => r.status === 'maintenance').length;
    const available = rooms.filter((r) => r.status === 'available').length;
    const lowStock = foodItems.filter((i) => i.stock <= i.lowStockThreshold).length;
    const roomRev = bookings
      .filter((b) => b.status !== 'cancelled')
      .reduce((s, b) => s + b.roomTotal, 0);
    const foodRev = foodOrders.reduce((s, o) => s + o.totalAmount, 0);
    return {
      totalBookings: bookings.length,
      pending,
      confirmed,
      maintenance,
      available,
      lowStock,
      totalRevenue: roomRev + foodRev,
    };
  }, [bookings, rooms, foodItems, foodOrders]);

  const guestsDirectory = useMemo(() => {
    const map = new Map<
      string,
      { name: string; contact: string; stays: number; spent: number; lastCheckIn: string }
    >();
    for (const b of bookings) {
      const key = b.guestName.trim().toLowerCase();
      const prev = map.get(key) ?? {
        name: b.guestName,
        contact: b.guestContact,
        stays: 0,
        spent: 0,
        lastCheckIn: b.checkInDate,
      };
      prev.stays += 1;
      if (b.status !== 'cancelled') prev.spent += b.roomTotal + b.foodTotal;
      if (b.checkInDate > prev.lastCheckIn) prev.lastCheckIn = b.checkInDate;
      if (!prev.contact && b.guestContact) prev.contact = b.guestContact;
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.spent - a.spent);
  }, [bookings]);

  async function handleSignIn() {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      if (cred?.accessToken) {
        setSheetsAccessToken(cred.accessToken);
        setHasSheetsToken(true);
        autoSyncPausedRef.current = false;
        setSheetsSyncError(null);
      }
    } catch (err) {
      setAuthError(formatFriendlyAuthError(err));
    }
  }

  async function handleConnectGoogleSheets(): Promise<boolean> {
    setSheetsSyncError(null);
    try {
      const current = auth.currentUser;
      const result = current
        ? await reauthenticateWithPopup(current, googleProvider)
        : await signInWithPopup(auth, googleProvider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      if (!cred?.accessToken) {
        throw new Error('Could not obtain Google Sheets access. Please try again and check the spreadsheets permission box.');
      }
      setSheetsAccessToken(cred.accessToken);
      setHasSheetsToken(true);
      autoSyncPausedRef.current = false;
      lastPendingFlushedRef.current = null;
      notify('Google Sheets connected for this session.');
      return true;
    } catch (err) {
      const msg = formatFriendlyAuthError(err);
      setSheetsSyncError(msg);
      notify(msg, 'error');
      return false;
    }
  }

  async function handleCreateAndSyncSheet(title: string, timeFrame: TimeFrameSelection) {
    const token = getSheetsAccessToken();
    if (!token) throw new SheetsAuthError('Please connect Google Sheets first.');
    isSyncingRef.current = true;
    setIsSyncingSheets(true);
    setSheetsSyncError(null);
    try {
      const { filtered, label } = filterCrmDataByTimeFrame(liveDataPayload, timeFrame);
      const created = await createBackupSpreadsheet(title, token);
      const { summary } = await syncCrmToSpreadsheet(
        created.spreadsheetId,
        filtered,
        token,
        label
      );
      await saveSheetsSyncConfig({
        spreadsheetId: created.spreadsheetId,
        spreadsheetTitle: created.title,
        spreadsheetUrl: created.spreadsheetUrl,
        autoSync: false,
        lastSyncedBy: user?.email ?? 'Head Admin',
        lastSyncSummary: summary,
        markSyncedNow: true,
        clearPending: true,
      });
      setLastLocalSyncTime(new Date().toLocaleTimeString());
      void logAuditEvent({
        eventType: 'sync',
        entityType: 'sheets',
        entityId: created.spreadsheetId,
        entityLabel: created.title,
        summary: `Created backup spreadsheet "${created.title}" (${summary})`,
      });
      notify(`Created & synced "${created.title}" (${label}).`);
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        clearSheetsAccessToken();
        setHasSheetsToken(false);
        setSheetsSyncError(err.message);
      }
      throw err;
    } finally {
      isSyncingRef.current = false;
      setIsSyncingSheets(false);
    }
  }

  async function handleLinkExistingAndSync(spreadsheetId: string, timeFrame: TimeFrameSelection) {
    const token = getSheetsAccessToken();
    if (!token) throw new SheetsAuthError('Please connect Google Sheets first.');
    isSyncingRef.current = true;
    setIsSyncingSheets(true);
    setSheetsSyncError(null);
    try {
      const { filtered, label } = filterCrmDataByTimeFrame(liveDataPayload, timeFrame);
      const { metadata, summary } = await syncCrmToSpreadsheet(
        spreadsheetId,
        filtered,
        token,
        label
      );
      await saveSheetsSyncConfig({
        spreadsheetId: metadata.spreadsheetId,
        spreadsheetTitle: metadata.title,
        spreadsheetUrl: metadata.spreadsheetUrl,
        autoSync: sheetsConfig?.autoSync ?? false,
        lastSyncedBy: user?.email ?? 'Head Admin',
        lastSyncSummary: summary,
        markSyncedNow: true,
        clearPending: true,
      });
      setLastLocalSyncTime(new Date().toLocaleTimeString());
      void logAuditEvent({
        eventType: 'sync',
        entityType: 'sheets',
        entityId: metadata.spreadsheetId,
        entityLabel: metadata.title,
        summary: `Linked & synced "${metadata.title}" (${summary})`,
      });
      notify(`Linked & synced "${metadata.title}" (${label}).`);
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        clearSheetsAccessToken();
        setHasSheetsToken(false);
        setSheetsSyncError(err.message);
      }
      throw err;
    } finally {
      isSyncingRef.current = false;
      setIsSyncingSheets(false);
    }
  }

  async function handleManualSheetsSync(timeFrame: TimeFrameSelection) {
    if (!sheetsConfig?.spreadsheetId) throw new Error('No spreadsheet is linked yet.');
    const token = getSheetsAccessToken();
    const { filtered, label } = filterCrmDataByTimeFrame(liveDataPayload, timeFrame);

    isSyncingRef.current = true;
    setIsSyncingSheets(true);
    setSheetsSyncError(null);
    try {
      if (!token && serverRelayStatus.serverRelayReady && auth.currentUser) {
        const idToken = await auth.currentUser.getIdToken();
        const relayResult = await triggerServerSheetsSync(idToken, filtered, label);
        if (!relayResult.synced) {
          throw new Error('Server relay could not update the spreadsheet right now.');
        }
        await saveSheetsSyncConfig({
          spreadsheetId: sheetsConfig.spreadsheetId,
          spreadsheetTitle: sheetsConfig.spreadsheetTitle,
          spreadsheetUrl: sheetsConfig.spreadsheetUrl,
          autoSync: sheetsConfig.autoSync,
          lastSyncedBy: user?.email ?? 'Head Admin',
          lastSyncSummary: `Server relay sync (${label})`,
          markSyncedNow: true,
          clearPending: true,
        });
        setLastLocalSyncTime(new Date().toLocaleTimeString());
        notify(`Spreadsheet backup updated (${label}).`);
        return;
      }

      if (!token) throw new SheetsAuthError('Please connect Google Sheets first.');

      const { metadata, summary } = await syncCrmToSpreadsheet(
        sheetsConfig.spreadsheetId,
        filtered,
        token,
        label
      );
      await saveSheetsSyncConfig({
        spreadsheetId: metadata.spreadsheetId,
        spreadsheetTitle: metadata.title,
        spreadsheetUrl: metadata.spreadsheetUrl,
        autoSync: sheetsConfig.autoSync,
        lastSyncedBy: user?.email ?? 'Head Admin',
        lastSyncSummary: summary,
        markSyncedNow: true,
        clearPending: true,
      });
      setLastLocalSyncTime(new Date().toLocaleTimeString());
      void logAuditEvent({
        eventType: 'sync',
        entityType: 'sheets',
        entityId: metadata.spreadsheetId,
        entityLabel: metadata.title,
        summary: `Manual sync to "${metadata.title}" (${summary})`,
      });
      notify(`Spreadsheet backup updated (${label}).`);
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        clearSheetsAccessToken();
        setHasSheetsToken(false);
        setSheetsSyncError(err.message);
      }
      throw err;
    } finally {
      isSyncingRef.current = false;
      setIsSyncingSheets(false);
    }
  }

  async function handleCreateBackupCopy(timeFrame: TimeFrameSelection) {
    const token = getSheetsAccessToken();
    if (!token) throw new SheetsAuthError('Please connect Google Sheets first.');
    isSyncingRef.current = true;
    setIsSyncingSheets(true);
    setSheetsSyncError(null);
    try {
      const { filtered, label } = filterCrmDataByTimeFrame(liveDataPayload, timeFrame);
      const stamp = new Date().toLocaleString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      const copyTitle = `Bookify Snapshot — ${stamp}`;
      const created = await createBackupSpreadsheet(copyTitle, token);
      const { summary } = await syncCrmToSpreadsheet(
        created.spreadsheetId,
        filtered,
        token,
        label
      );
      void logAuditEvent({
        eventType: 'sync',
        entityType: 'sheets',
        entityId: created.spreadsheetId,
        entityLabel: created.title,
        summary: `Saved recovery snapshot copy "${created.title}" (${summary})`,
      });
      notify(`Saved backup copy "${created.title}" (${label}).`);
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        clearSheetsAccessToken();
        setHasSheetsToken(false);
        setSheetsSyncError(err.message);
      }
      throw err;
    } finally {
      isSyncingRef.current = false;
      setIsSyncingSheets(false);
    }
  }

  async function handleToggleSheetsAutoSync(enabled: boolean) {
    if (!sheetsConfig) return;
    await saveSheetsSyncConfig({
      spreadsheetId: sheetsConfig.spreadsheetId,
      spreadsheetTitle: sheetsConfig.spreadsheetTitle,
      spreadsheetUrl: sheetsConfig.spreadsheetUrl,
      autoSync: enabled,
      lastSyncedBy: sheetsConfig.lastSyncedBy,
      lastSyncSummary: sheetsConfig.lastSyncSummary,
    });
    autoSyncPausedRef.current = false;
    void logAuditEvent({
      eventType: 'sync',
      entityType: 'sheets',
      entityId: sheetsConfig.spreadsheetId,
      entityLabel: sheetsConfig.spreadsheetTitle,
      summary: enabled
        ? `Enabled automatic sync for "${sheetsConfig.spreadsheetTitle}"`
        : `Disabled automatic sync for "${sheetsConfig.spreadsheetTitle}"`,
    });
    notify(enabled ? 'Auto-sync enabled for CRM changes.' : 'Auto-sync turned off.');
  }

  async function handleInspectSheetsBackup(): Promise<BackupTabInspection[]> {
    const token = getSheetsAccessToken();
    if (!token) throw new SheetsAuthError('Please connect Google Sheets first.');
    if (!sheetsConfig?.spreadsheetId) throw new Error('No spreadsheet is linked yet.');
    try {
      const { tabs } = await inspectSpreadsheetBackup(
        sheetsConfig.spreadsheetId,
        liveDataPayload,
        token
      );
      return tabs;
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        clearSheetsAccessToken();
        setHasSheetsToken(false);
        setSheetsSyncError(err.message);
      }
      throw err;
    }
  }

  async function handleDisconnectSheets() {
    const title = sheetsConfig?.spreadsheetTitle ?? 'spreadsheet';
    const id = sheetsConfig?.spreadsheetId ?? '';
    await clearSheetsSyncConfig();
    void logAuditEvent({
      eventType: 'sync',
      entityType: 'sheets',
      entityId: id,
      entityLabel: title,
      summary: `Unlinked backup spreadsheet "${title}"`,
    });
    notify('Unlinked Google Sheets backup spreadsheet.');
  }

  async function handleSignOut() {
    setProfileMenuOpen(false);
    const current = auth.currentUser;
    if (current) {
      await logAuditEvent({
        eventType: 'logout',
        entityType: 'auth',
        entityId: current.uid,
        entityLabel: current.email ?? 'Account',
        summary: `Signed out of Bookify Admin (${current.email ?? 'unknown email'})`,
      });
      try {
        window.sessionStorage.removeItem(`bookify-login-logged-${current.uid}`);
      } catch {
        // ignore storage restrictions
      }
    }
    clearSheetsAccessToken();
    setHasSheetsToken(false);
    setCustomToken(null);
    setCustomUser(null);
    setServerDutyState(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
  }

  async function handleSeedSample() {
    if (!isHeadAdmin) {
      notify('Only the Head Admin can initialize sample rooms and inventory.', 'error');
      return;
    }
    setSeeding(true);
    try {
      await seedSampleEstablishmentData();
      notify('Loaded 8 sample rooms, reservations, and snacks & drinks inventory.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load sample setup.', 'error');
    } finally {
      setSeeding(false);
    }
  }

  async function handleCreateEightRooms() {
    if (!isHeadAdmin) {
      notify('Only the Head Admin can add rooms.', 'error');
      return;
    }
    setSeeding(true);
    try {
      const added = await createEightDefaultRooms(rooms);
      notify(
        added > 0
          ? `Created ${added} room${added === 1 ? '' : 's'} (101–104, 201–204).`
          : 'All 8 default rooms already exist.'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create 8 rooms.', 'error');
    } finally {
      setSeeding(false);
    }
  }

  async function handleSaveRoom(input: RoomFormInput, existingId?: string) {
    if (!isHeadAdmin) {
      throw new Error('Only the Head Admin can add or edit rooms.');
    }
    if (existingId) {
      await updateRoomDetails(existingId, input);
      notify(`Updated Room ${input.roomNumber}.`);
    } else {
      await createRoom(input);
      notify(`Added Room ${input.roomNumber}.`);
    }
  }

  async function handleSaveFood(input: FoodItemFormInput, existingId?: string) {
    if (!isHeadAdmin) {
      throw new Error('Only the Head Admin can add or edit snacks and drinks.');
    }
    if (existingId) {
      await updateFoodItem(existingId, input);
      notify(`Updated ${input.name}.`);
    } else {
      await createFoodItem(input);
      notify(`Added ${input.name} to inventory.`);
    }
  }

  function renderRoomBoard() {
    return (
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-white/10 bg-white/[0.04] p-0.5">
              {(
                [
                  ['all', `All (${rooms.length})`],
                  ['available', `Available (${metrics.available})`],
                  ['booked', `Booked (${metrics.confirmed})`],
                  ['maintenance', `Maintenance (${metrics.maintenance})`],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setRoomStatusFilter(val)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    roomStatusFilter === val
                      ? 'bg-violet-500/30 text-white border border-violet-400/35'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {floors.length > 1 ? (
              <select
                value={floorFilter === 'all' ? 'all' : String(floorFilter)}
                onChange={(e) =>
                  setFloorFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                aria-label="Filter by floor"
                className="glass-input rounded-xl px-3 py-1.5 text-xs font-medium text-white"
              >
                <option value="all" className="bg-slate-900">All floors</option>
                {floors.map((fl) => (
                  <option key={fl} value={fl} className="bg-slate-900">
                    Floor {fl}
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          {isHeadAdmin ? (
            <div className="flex items-center gap-2">
              {rooms.length < 8 ? (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleCreateEightRooms}
                  className="btn-glow-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60 whitespace-nowrap"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  {seeding ? 'Creating…' : 'Create 8 rooms'}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setEditingRoom(null);
                  setRoomFormOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add room
              </button>
            </div>
          ) : null}
        </div>

        {roomsByFloor.length === 0 ? (
          <div className="glass-panel rounded-2xl p-10 text-center text-sm text-slate-300">
            No rooms match the current filter.
          </div>
        ) : (
          <div className="space-y-5">
            {roomsByFloor.map(([floor, list]) => (
              <section key={floor}>
                <h3 className="mb-3 text-xs font-semibold text-slate-400">
                  Floor {floor} · <span className="tabular-nums">{list.length} rooms</span>
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {list.map((room) => (
                    <RoomCard
                      key={room.id}
                      room={room}
                      activeBooking={
                        room.activeBookingId ? bookingById.get(room.activeBookingId) : undefined
                      }
                      onSelect={(r) => setSelectedRoomId(r.id)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="ambient-canvas flex min-h-screen items-center justify-center">
        <p className="text-sm font-medium text-slate-300">Loading Bookify Admin…</p>
      </div>
    );
  }

  if (!user && customToken && customUser?.role === 'staff') {
    return (
      <StaffPortal
        token={customToken}
        user={customUser}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onSignOut={() => {
          setCustomToken(null);
          setCustomUser(null);
          setServerDutyState(null);
        }}
      />
    );
  }

  if (!user && customToken && customUser?.role === 'head_admin') {
    return (
      <div className="ambient-canvas min-h-screen p-3 sm:p-6">
        <div className="glass-shell mx-auto flex max-w-6xl flex-col overflow-hidden rounded-3xl">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
            <div>
              <h1 className="text-base font-semibold text-white">
                Head Admin — Staff Duty, Roster &amp; Bypass Console
              </h1>
              <p className="text-xs text-slate-400">
                Signed in with username{' '}
                <strong className="font-mono text-slate-200">{customUser.username}</strong>. Connect
                Google anytime to unlock Rooms, Bookings &amp; Sheets.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-slate-200 hover:bg-white/10"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-amber-300" />
                ) : (
                  <Moon className="h-4 w-4 text-indigo-600" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="btn-glow-primary h-9 rounded-xl px-3.5 text-xs font-semibold text-white hover:opacity-95"
              >
                Connect Google for Full CRM
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </header>
          <main className="p-5 sm:p-6">
            {toast ? (
              <div
                role="status"
                className={`mb-4 rounded-xl border px-4 py-2.5 text-xs font-medium ${
                  toast.kind === 'error'
                    ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                    : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                }`}
              >
                {toast.text}
              </div>
            ) : null}
            <StaffDutyView
              shifts={[]}
              currentUserName={customUser.displayName}
              isHeadAdmin={true}
              getAuthToken={getDutyAuthToken}
              serverDutyState={serverDutyState}
              onRefreshServerDuty={refreshServerDutyState}
              onSaveShift={async (input) => {
                notify(`Saved duty roster for ${formatShortDate(input.date)}.`);
              }}
              onDeleteShift={async (date) => {
                notify(`Removed duty record for ${formatShortDate(date)}.`);
              }}
            />
          </main>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <SignInScreen
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onCustomLoginSuccess={(token, u) => {
          setCustomToken(token);
          setCustomUser(u);
          setAuthError(null);
        }}
        authError={authError}
      />
    );
  }

  if (!isAdminUser) {
    return (
      <SignInScreen
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onCustomLoginSuccess={(token, u) => {
          setCustomToken(token);
          setCustomUser(u);
          setAuthError(null);
        }}
        unauthorizedEmail={user.email ?? 'Unknown account'}
      />
    );
  }

  const displayName = user.displayName || (user.email ? user.email.split('@')[0] : 'Admin');
  const alertCount = metrics.pending + metrics.maintenance + metrics.lowStock;

  return (
    <div className="ambient-canvas flex h-screen overflow-hidden p-0 lg:p-3">
      {/* Floating main glass shell window */}
      <div className="glass-shell flex h-full w-full overflow-hidden lg:rounded-3xl">
        {/* 1. Fixed Left Sidebar (desktop) */}
        <div className="hidden h-full w-[228px] shrink-0 lg:block">
          <SidebarNav
            activeView={activeView}
            onSelectView={(v) => {
              setActiveView(v);
              setSelectedBookingId(null);
            }}
            pendingCount={metrics.pending}
            maintenanceCount={metrics.maintenance}
            isHeadAdmin={isHeadAdmin}
          />
        </div>

        {/* Mobile Left Sidebar Drawer */}
        {mobileNavOpen ? (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="absolute inset-0 bg-black/60"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden="true"
            />
            <div className="relative h-full w-[248px]">
              <SidebarNav
                activeView={activeView}
                onSelectView={(v) => {
                  setActiveView(v);
                  setSelectedBookingId(null);
                }}
                pendingCount={metrics.pending}
                maintenanceCount={metrics.maintenance}
                isHeadAdmin={isHeadAdmin}
                onCloseMobile={() => setMobileNavOpen(false)}
              />
            </div>
          </div>
        ) : null}

        {/* Center + Right Workspace */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* 2. Top Header Bar */}
          <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-white/10 px-4 lg:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-slate-200 hover:bg-white/10 lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>

              <div className="relative w-full max-w-md">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Search bookings, guests, rooms…"
                  className="glass-input w-full rounded-full py-2 pl-10 pr-4 text-xs sm:text-sm"
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {/* Theme preference toggle (White / Dark mode) */}
              <button
                type="button"
                onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                title={theme === 'dark' ? 'Switch to white theme' : 'Switch to dark mode'}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-slate-200 transition-colors hover:bg-white/10"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-amber-300" />
                ) : (
                  <Moon className="h-4 w-4 text-indigo-600" />
                )}
              </button>

              {/* Toggle scrollable Snacks & Drinks Inventory sidebar */}
              <button
                type="button"
                onClick={() => {
                  setSelectedBookingId(null);
                  setFoodSidebarOpen((prev) => !prev);
                }}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  foodSidebarOpen && !selectedBooking
                    ? 'border-violet-400/40 bg-violet-500/20 text-white'
                    : 'border-white/10 bg-white/[0.05] text-slate-200 hover:bg-white/10'
                }`}
              >
                <Package className="h-3.5 w-3.5 text-violet-300" />
                <span className="hidden sm:inline">Snacks &amp; Drinks</span>
              </button>

              {/* Notifications button */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifMenuOpen((v) => !v);
                    setProfileMenuOpen(false);
                  }}
                  aria-label="Notifications"
                  className="relative flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-slate-200 hover:bg-white/10"
                >
                  <Bell className="h-4 w-4" />
                  {alertCount > 0 ? (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[10px] font-bold text-slate-950">
                      {alertCount}
                    </span>
                  ) : null}
                </button>

                {notifMenuOpen ? (
                  <div className="glass-panel-strong absolute right-0 top-11 z-30 w-64 rounded-2xl p-3 shadow-2xl">
                    <p className="px-1 text-xs font-semibold text-white">Action alerts</p>
                    <div className="mt-2 space-y-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setNotifMenuOpen(false);
                          setActiveView('bookings');
                        }}
                        className="flex w-full justify-between rounded-lg px-2 py-1.5 text-slate-300 hover:bg-white/10"
                      >
                        <span>Pending approvals</span>
                        <span className="font-mono font-semibold text-amber-300">{metrics.pending}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifMenuOpen(false);
                          setActiveView('rooms');
                          setRoomStatusFilter('maintenance');
                        }}
                        className="flex w-full justify-between rounded-lg px-2 py-1.5 text-slate-300 hover:bg-white/10"
                      >
                        <span>Rooms in maintenance</span>
                        <span className="font-mono font-semibold text-orange-300">{metrics.maintenance}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifMenuOpen(false);
                          setSelectedBookingId(null);
                          setFoodSidebarOpen(true);
                        }}
                        className="flex w-full justify-between rounded-lg px-2 py-1.5 text-slate-300 hover:bg-white/10"
                      >
                        <span>Low-stock snacks &amp; drinks</span>
                        <span className="font-mono font-semibold text-rose-300">{metrics.lowStock}</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Admin profile dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen((v) => !v);
                    setNotifMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] py-1 pl-1 pr-2.5 text-left transition-colors hover:bg-white/10"
                >
                  <span className="keep-white flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-cyan-500 text-[11px] font-semibold text-white">
                    {initials(displayName)}
                  </span>
                  <div className="hidden leading-tight md:block">
                    <p className="max-w-[120px] truncate text-xs font-medium text-white">
                      {displayName}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {isHeadAdmin ? 'Head Admin' : 'Staff'}
                    </p>
                  </div>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                </button>

                {profileMenuOpen ? (
                  <div className="glass-panel-strong absolute right-0 top-11 z-30 w-52 rounded-2xl p-1.5 shadow-2xl">
                    <p className="truncate px-3 py-1.5 text-[11px] text-slate-400">
                      {user.email}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setActiveView('settings');
                      }}
                      className="w-full rounded-lg px-3 py-2 text-left text-xs text-slate-200 hover:bg-white/10"
                    >
                      Settings
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-rose-300 hover:bg-rose-500/15"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </header>

          {/* Body split: Scrollable Main Content + Optional Scrollable Food Sidebar / Quick View */}
          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            {/* 3. Main Content Area */}
            <main className="thin-scroll flex-1 overflow-y-auto px-4 py-5 lg:px-6 lg:py-6">
              {toast ? (
                <div
                  role="status"
                  className={`mb-4 rounded-xl border px-4 py-2.5 text-xs font-medium ${
                    toast.kind === 'error'
                      ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                      : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                  }`}
                >
                  {toast.text}
                </div>
              ) : null}

              {/* Page Header */}
              <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-white">
                    {activeView === 'bookings'
                      ? 'Booking Handling Admin'
                      : activeView === 'dashboard'
                      ? 'Dashboard & Room Board'
                      : activeView === 'rooms'
                      ? 'Rooms & Status Board'
                      : activeView === 'duty'
                      ? 'Staff Duty Roster'
                      : activeView === 'schedules'
                      ? 'Coverage Calendar & Schedules'
                      : activeView === 'guests'
                      ? 'Guest Directory'
                      : activeView === 'payments'
                      ? 'Payments & Total Charges'
                      : activeView === 'analytics'
                      ? 'Analytics'
                      : activeView === 'history'
                      ? 'Login & Edit History'
                      : activeView === 'backup'
                      ? 'Google Sheets Backup & Sync'
                      : 'Settings'}
                  </h1>
                </div>

                {isHeadAdmin ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRoom(null);
                        setRoomFormOpen(true);
                      }}
                      className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-white/10 whitespace-nowrap"
                    >
                      + Add Room
                    </button>
                  </div>
                ) : null}
              </div>

              {/* Empty onboarding state when Firestore has no rooms yet */}
              {!loadingData && rooms.length === 0 ? (
                <div className="glass-panel rounded-3xl px-6 py-14 text-center">
                  <h2 className="text-lg font-semibold text-white">Set up your rooms &amp; menu</h2>
                  <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
                    {isHeadAdmin
                      ? 'Add rooms manually or load 8 sample rooms, a pending approval request, and 6 snacks & drinks items in one click.'
                      : 'No rooms are configured yet. Ask the Head Admin to add rooms and snacks & drinks inventory.'}
                  </p>
                  {isHeadAdmin ? (
                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        disabled={seeding}
                        onClick={handleCreateEightRooms}
                        className="btn-glow-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
                      >
                        <LayoutGrid className="h-4 w-4" />
                        {seeding ? 'Creating rooms…' : 'Create 8 rooms'}
                      </button>
                      <button
                        type="button"
                        disabled={seeding}
                        onClick={handleSeedSample}
                        className="inline-flex items-center gap-2 rounded-xl border border-violet-400/35 bg-violet-500/20 px-4 py-2.5 text-sm font-medium text-violet-100 hover:bg-violet-500/30 disabled:opacity-60"
                      >
                        Load sample setup
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRoom(null);
                          setRoomFormOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-sm font-medium text-white hover:bg-white/10"
                      >
                        <Plus className="h-4 w-4" />
                        Add single room
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : loadingData ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="h-32 animate-pulse rounded-2xl bg-white/[0.06]" />
                    ))}
                  </div>
                  <div className="h-72 animate-pulse rounded-2xl bg-white/[0.06]" />
                </div>
              ) : (
                <div className="space-y-6 pb-8">
                  {/* 4-column KPI stat grid shown on Dashboard & Bookings */}
                  {(activeView === 'bookings' || activeView === 'dashboard') ? (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                      <KpiCard
                        label="Total Bookings"
                        value={metrics.totalBookings.toLocaleString()}
                        sublabel={`${metrics.available} rooms free`}
                        icon={CalendarCheck2}
                        cornerIcon={TrendingUp}
                        accent="blue"
                        sparkline={[3, 4, 3, 6, 5, Math.max(2, metrics.totalBookings)]}
                      />
                      <KpiCard
                        label="Pending Approval"
                        value={metrics.pending}
                        sublabel={metrics.maintenance > 0 ? `${metrics.maintenance} maintenance` : 'All clear'}
                        icon={Clock}
                        cornerIcon={ArrowLeftRight}
                        accent="amber"
                        sparkline={[2, 4, 3, 2, 3, Math.max(1, metrics.pending)]}
                      />
                      <KpiCard
                        label="Confirmed Active"
                        value={metrics.confirmed}
                        sublabel={`${rooms.length} total rooms`}
                        icon={CalendarClock}
                        cornerIcon={Check}
                        accent="emerald"
                        sparkline={[2, 3, 5, 4, 6, Math.max(1, metrics.confirmed)]}
                      />
                      <KpiCard
                        label="Revenue"
                        value={formatCurrency(metrics.totalRevenue)}
                        sublabel="Rooms + snacks & drinks"
                        icon={DollarSign}
                        cornerIcon={TrendingUp}
                        accent="purple"
                        sparkline={[18, 25, 22, 34, 31, Math.max(20, Math.round(metrics.totalRevenue / 40))]}
                      />
                    </div>
                  ) : null}

                  {/* Active Route View */}
                  {activeView === 'bookings' ? (
                    <BookingsTable
                      bookings={bookings}
                      rooms={rooms}
                      globalSearch={globalSearch}
                      selectedBookingId={selectedBookingId}
                      onSelectBooking={(b) => setSelectedBookingId(b.id)}
                      onApproveBooking={async (b) => {
                        await approvePendingBooking(b.id, b.roomId);
                        notify(`Approved ${shortBookingCode(b.id)} — Room ${b.roomNumber} is now red.`);
                      }}
                      onCheckOutBooking={async (b) => {
                        await closeBooking(b.id, b.roomId, 'checked_out');
                        notify(`Checked out ${b.guestName} — Room ${b.roomNumber} is now green.`);
                      }}
                      onCancelBooking={async (b) => {
                        await closeBooking(b.id, b.roomId, 'cancelled');
                        notify(`Cancelled ${shortBookingCode(b.id)}.`);
                      }}
                      onOpenRoomById={(id) => setSelectedRoomId(id)}
                      onAddBooking={() => setBookingModalOpen(true)}
                    />
                  ) : null}

                  {activeView === 'dashboard' ? (
                    <>
                      {renderRoomBoard()}
                      <BookingsTable
                        bookings={bookings}
                        rooms={rooms}
                        globalSearch={globalSearch}
                        selectedBookingId={selectedBookingId}
                        onSelectBooking={(b) => setSelectedBookingId(b.id)}
                        onApproveBooking={async (b) => {
                          await approvePendingBooking(b.id, b.roomId);
                          notify(`Approved ${shortBookingCode(b.id)} — Room ${b.roomNumber} is now red.`);
                        }}
                        onCheckOutBooking={async (b) => {
                          await closeBooking(b.id, b.roomId, 'checked_out');
                          notify(`Checked out ${b.guestName} — Room ${b.roomNumber} is now green.`);
                        }}
                        onCancelBooking={async (b) => {
                          await closeBooking(b.id, b.roomId, 'cancelled');
                          notify(`Cancelled ${shortBookingCode(b.id)}.`);
                        }}
                        onOpenRoomById={(id) => setSelectedRoomId(id)}
                        onAddBooking={() => setBookingModalOpen(true)}
                      />
                    </>
                  ) : null}

                  {activeView === 'rooms' ? renderRoomBoard() : null}

                  {activeView === 'duty' ? (
                    <StaffDutyView
                      shifts={dutyShifts}
                      currentUserName={displayName}
                      isHeadAdmin={isHeadAdmin}
                      getAuthToken={isHeadAdmin ? getDutyAuthToken : undefined}
                      serverDutyState={serverDutyState}
                      onRefreshServerDuty={refreshServerDutyState}
                      onSaveShift={async (input) => {
                        await saveDutyShift(input);
                        notify(`Saved duty roster for ${formatShortDate(input.date)}.`);
                      }}
                      onDeleteShift={async (date) => {
                        if (!isHeadAdmin) {
                          notify('Only the Head Admin can remove duty records.', 'error');
                          return;
                        }
                        await deleteDutyShift(date);
                        notify(`Removed duty record for ${formatShortDate(date)}.`);
                      }}
                    />
                  ) : null}

                  {activeView === 'schedules' ? (
                    <div className="space-y-6">
                      <ChargesCalendarView
                        bookings={bookings}
                        rooms={rooms}
                        foodOrders={foodOrders}
                        onSelectBooking={(b) => setSelectedBookingId(b.id)}
                        onOpenRoom={(roomId) => setSelectedRoomId(roomId)}
                      />

                      <div className="glass-panel overflow-hidden rounded-2xl">
                        <div className="border-b border-white/10 px-5 py-3.5">
                          <h2 className="text-sm font-semibold text-white">Upcoming &amp; active stay schedule</h2>
                        </div>
                        <ul className="divide-y divide-white/[0.06]">
                          {bookings
                            .filter((b) => b.status === 'pending' || b.status === 'active')
                            .sort((a, b) => a.checkInDate.localeCompare(b.checkInDate))
                            .map((b) => (
                              <li
                                key={b.id}
                                onClick={() => setSelectedBookingId(b.id)}
                                className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-white/[0.04]"
                              >
                                <div>
                                  <p className="text-sm font-medium text-white">
                                    Room {b.roomNumber} · {b.guestName}
                                  </p>
                                  <p className="text-xs text-slate-400">
                                    {formatShortDate(b.checkInDate)} – {formatShortDate(b.checkOutDate)} ({b.nights} nt)
                                  </p>
                                </div>
                                <div className="flex items-center gap-3">
                                  <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums">
                                    {formatCurrency(b.roomTotal + b.foodTotal)}
                                  </span>
                                  <span
                                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                      b.status === 'pending'
                                        ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                                        : 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                                    }`}
                                  >
                                    {b.status === 'pending' ? 'Pending' : 'Booked'}
                                  </span>
                                </div>
                              </li>
                            ))}
                        </ul>
                      </div>
                    </div>
                  ) : null}

                  {activeView === 'guests' ? (
                    <div className="glass-panel overflow-hidden rounded-2xl">
                      <div className="border-b border-white/10 px-5 py-3.5">
                        <h2 className="text-sm font-semibold text-white">
                          Guest directory ({guestsDirectory.length})
                        </h2>
                      </div>
                      <div className="thin-scroll overflow-x-auto">
                        <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                          <thead>
                            <tr className="border-b border-white/10 bg-white/[0.03] text-xs font-medium text-slate-400">
                              <th className="px-5 py-3">Guest</th>
                              <th className="px-4 py-3">Contact</th>
                              <th className="px-4 py-3 text-right">Stays</th>
                              <th className="px-4 py-3">Latest Check-in</th>
                              <th className="px-5 py-3 text-right">Total Spend</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.06]">
                            {guestsDirectory.map((g) => (
                              <tr key={g.name} className="hover:bg-white/[0.04]">
                                <td className="px-5 py-3">
                                  <div className="flex items-center gap-2.5">
                                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-violet-500/25 text-[11px] font-semibold text-white">
                                      {initials(g.name)}
                                    </span>
                                    <span className="font-medium text-white">{g.name}</span>
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-300">
                                  {g.contact || '—'}
                                </td>
                                <td className="px-4 py-3 text-right font-mono text-xs text-slate-200 tabular-nums">
                                  {g.stays}
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-300 tabular-nums">
                                  {formatShortDate(g.lastCheckIn)}
                                </td>
                                <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-emerald-300 tabular-nums">
                                  {formatCurrency(g.spent)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : null}

                  {activeView === 'payments' ? (
                    <div className="space-y-5">
                      <div className="inline-flex items-center rounded-xl border border-white/10 bg-white/[0.04] p-0.5">
                        <button
                          type="button"
                          onClick={() => setPaymentsTab('charges')}
                          className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                            paymentsTab === 'charges'
                              ? 'border border-violet-400/40 bg-violet-500/30 text-white'
                              : 'border border-transparent text-slate-400 hover:text-white'
                          }`}
                        >
                          Charges &amp; Calendar
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentsTab('catalog')}
                          className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                            paymentsTab === 'catalog'
                              ? 'border border-violet-400/40 bg-violet-500/30 text-white'
                              : 'border border-transparent text-slate-400 hover:text-white'
                          }`}
                        >
                          Catalog &amp; Sales Log
                        </button>
                      </div>

                      {paymentsTab === 'charges' ? (
                        <ChargesCalendarView
                          bookings={bookings}
                          rooms={rooms}
                          foodOrders={foodOrders}
                          onSelectBooking={(b) => setSelectedBookingId(b.id)}
                          onOpenRoom={(roomId) => setSelectedRoomId(roomId)}
                        />
                      ) : (
                        <FoodSalesView
                          foodItems={foodItems}
                          foodOrders={foodOrders}
                          isHeadAdmin={isHeadAdmin}
                          onAddItem={() => {
                            setEditingFood(null);
                            setFoodFormOpen(true);
                          }}
                          onEditItem={(item) => {
                            setEditingFood(item);
                            setFoodFormOpen(true);
                          }}
                          onSellItem={(item) => {
                            setSellItemPreset(item);
                            setSellBookingPreset(null);
                            setSellModalOpen(true);
                          }}
                          onRecordGeneralSale={() => {
                            setSellItemPreset(null);
                            setSellBookingPreset(null);
                            setSellModalOpen(true);
                          }}
                        />
                      )}
                    </div>
                  ) : null}

                  {activeView === 'analytics' ? (
                    <ReportsView
                      rooms={rooms}
                      bookings={bookings}
                      foodItems={foodItems}
                      foodOrders={foodOrders}
                      isHeadAdmin={isHeadAdmin}
                      onEditFoodItem={(item) => {
                        setEditingFood(item);
                        setFoodFormOpen(true);
                      }}
                      onOpenRoom={(room) => setSelectedRoomId(room.id)}
                    />
                  ) : null}

                  {activeView === 'history' && isHeadAdmin ? (
                    <HistoryView
                      logs={auditLogs}
                      loading={loadingAuditLogs}
                      onOpenBackup={() => setActiveView('backup')}
                    />
                  ) : null}

                  {activeView === 'backup' && isHeadAdmin ? (
                    <SheetsBackupView
                      isHeadAdmin={isHeadAdmin}
                      hasSheetsToken={hasSheetsToken}
                      serverRelayReady={serverRelayStatus.serverRelayReady}
                      serverRelayMode={serverRelayStatus.mode}
                      isSyncing={isSyncingSheets}
                      syncError={sheetsSyncError}
                      lastLocalSyncTime={lastLocalSyncTime}
                      config={sheetsConfig}
                      liveData={liveDataPayload}
                      onConnectGoogleSheets={handleConnectGoogleSheets}
                      onCreateAndSyncNew={handleCreateAndSyncSheet}
                      onLinkExistingAndSync={handleLinkExistingAndSync}
                      onManualSync={handleManualSheetsSync}
                      onCreateBackupCopy={handleCreateBackupCopy}
                      onToggleAutoSync={handleToggleSheetsAutoSync}
                      onInspectBackup={handleInspectSheetsBackup}
                      onDisconnect={handleDisconnectSheets}
                    />
                  ) : null}

                  {activeView === 'settings' ? (
                    <div className="glass-panel max-w-xl rounded-2xl p-6 space-y-5">
                      <div>
                        <h2 className="text-base font-semibold text-white">Account &amp; Establishment</h2>
                        <p className="mt-1 text-xs text-slate-400">
                          Signed in as <span className="text-slate-200">{user.email}</span>
                        </p>
                      </div>

                      {/* Interface Theme Preference */}
                      <div className="border-t border-white/10 pt-4 space-y-2.5">
                        <h3 className="text-xs font-semibold text-white">Appearance</h3>
                        <p className="text-xs text-slate-400">
                          Choose your preferred interface theme. Saved automatically on this browser.
                        </p>
                        <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1">
                          <button
                            type="button"
                            onClick={() => setTheme('light')}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                              theme === 'light'
                                ? 'border border-violet-400/40 bg-violet-500/20 text-white'
                                : 'border border-transparent text-slate-400 hover:text-white'
                            }`}
                          >
                            <Sun className="h-3.5 w-3.5 text-amber-500" />
                            White theme
                          </button>
                          <button
                            type="button"
                            onClick={() => setTheme('dark')}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                              theme === 'dark'
                                ? 'border border-violet-400/40 bg-violet-500/30 text-white'
                                : 'border border-transparent text-slate-400 hover:text-white'
                            }`}
                          >
                            <Moon className="h-3.5 w-3.5 text-indigo-300" />
                            Dark mode
                          </button>
                        </div>
                      </div>

                      {isHeadAdmin ? (
                        <div className="border-t border-white/10 pt-4 space-y-2.5">
                          <h3 className="text-xs font-semibold text-white">Data Tracing &amp; Recovery</h3>
                          <p className="text-xs text-slate-400">
                            {sheetsConfig
                              ? `Linked backup: ${sheetsConfig.spreadsheetTitle}`
                              : 'No Google Sheets backup linked yet.'}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setActiveView('backup')}
                              className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                            >
                              Manage Google Sheets Backup
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveView('history')}
                              className="rounded-xl border border-violet-400/35 bg-violet-500/15 px-3.5 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/25"
                            >
                              View Edit &amp; Login History
                            </button>
                          </div>
                        </div>
                      ) : null}

                      <div className="border-t border-white/10 pt-4 text-xs text-slate-300 space-y-2">
                        <p>
                          Access role:{' '}
                          <strong className="text-violet-200">
                            {isHeadAdmin
                              ? 'Head Admin (manages rooms, items & prices)'
                              : 'Staff (bookings & stock sales; prices locked)'}
                          </strong>
                        </p>
                        <p>Rooms configured: <strong className="font-mono text-white">{rooms.length}</strong></p>
                        <p>Snacks &amp; drinks items: <strong className="font-mono text-white">{foodItems.length}</strong></p>
                        <p>Active bookings: <strong className="font-mono text-white">{metrics.confirmed}</strong></p>
                        <p className="text-slate-400">
                          Only the Head Admin can change room rates, booking prices, or snacks &amp; drinks prices.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 border-t border-white/10 pt-4">
                        <button
                          type="button"
                          onClick={handleSignOut}
                          className="inline-flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Sign out
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </main>

            {/* Right Panel A: Independently Scrollable Snacks & Drinks Inventory Sidebar */}
            {foodSidebarOpen && !selectedBooking ? (
              <div className="hidden h-full w-[316px] shrink-0 p-3 pl-0 xl:block">
                <FoodInventorySidebar
                  foodItems={foodItems}
                  loading={loadingData}
                  adminEmail={user.email ?? 'Admin'}
                  isHeadAdmin={isHeadAdmin}
                  onAddItem={() => {
                    setEditingFood(null);
                    setFoodFormOpen(true);
                  }}
                  onEditItem={(item) => {
                    setEditingFood(item);
                    setFoodFormOpen(true);
                  }}
                  onSellItem={(item) => {
                    setSellItemPreset(item);
                    setSellBookingPreset(null);
                    setSellModalOpen(true);
                  }}
                  onAdjustStock={async (item, delta) => {
                    await adjustFoodStock(item.id, delta);
                  }}
                  onSignOut={handleSignOut}
                  onCloseMobile={() => setFoodSidebarOpen(false)}
                />
              </div>
            ) : null}

            {/* Mobile/LG overlay Snacks & Drinks Inventory Sidebar */}
            {foodSidebarOpen && !selectedBooking ? (
              <div className="fixed inset-0 z-40 flex justify-end bg-black/50 backdrop-blur-sm xl:hidden">
                <div
                  className="absolute inset-0"
                  onClick={() => setFoodSidebarOpen(false)}
                  aria-hidden="true"
                />
                <div className="relative m-3 h-[calc(100%-24px)] w-full max-w-[340px]">
                  <FoodInventorySidebar
                    foodItems={foodItems}
                    loading={loadingData}
                    adminEmail={user.email ?? 'Admin'}
                    isHeadAdmin={isHeadAdmin}
                    onAddItem={() => {
                      setEditingFood(null);
                      setFoodFormOpen(true);
                    }}
                    onEditItem={(item) => {
                      setEditingFood(item);
                      setFoodFormOpen(true);
                    }}
                    onSellItem={(item) => {
                      setSellItemPreset(item);
                      setSellBookingPreset(null);
                      setSellModalOpen(true);
                    }}
                    onAdjustStock={async (item, delta) => {
                      await adjustFoodStock(item.id, delta);
                    }}
                    onSignOut={handleSignOut}
                    onCloseMobile={() => setFoodSidebarOpen(false)}
                  />
                </div>
              </div>
            ) : null}

            {/* 4. Right Floating Overlay Drawer ("Booking Quick View") */}
            <BookingQuickViewDrawer
              booking={selectedBooking}
              rooms={rooms}
              foodOrders={foodOrders}
              onClose={() => setSelectedBookingId(null)}
              onApprove={async (b) => {
                await approvePendingBooking(b.id, b.roomId);
                notify(`Approved ${shortBookingCode(b.id)} — Room ${b.roomNumber} is now red.`);
              }}
              onToggleDiscount={async (bookingId, enabled) => {
                await toggleBookingSeniorPwdDiscount(bookingId, enabled);
                notify(
                  enabled
                    ? 'Applied Senior Citizen / PWD 20% discount.'
                    : 'Removed Senior Citizen / PWD discount.'
                );
              }}
              onCheckOut={async (b) => {
                await closeBooking(b.id, b.roomId, 'checked_out');
                notify(`Checked out ${b.guestName} — Room ${b.roomNumber} is now green.`);
              }}
              onCancel={async (b) => {
                await closeBooking(b.id, b.roomId, 'cancelled');
                notify(`Cancelled ${shortBookingCode(b.id)}.`);
                setSelectedBookingId(null);
              }}
              onChargeFood={(booking) => {
                setSellItemPreset(null);
                setSellBookingPreset(booking);
                setSellModalOpen(true);
              }}
              onManageRoom={(roomId) => {
                setSelectedBookingId(null);
                setSelectedRoomId(roomId);
              }}
            />
          </div>
        </div>
      </div>

      {/* Room Detail Slide-over Drawer */}
      <RoomDrawer
        room={selectedRoom}
        activeBooking={selectedRoomActiveBooking}
        roomFoodOrders={selectedRoomFoodOrders}
        isHeadAdmin={isHeadAdmin}
        onClose={() => setSelectedRoomId(null)}
        onBookRoom={async (input) => {
          await createBooking(input);
          notify(`Booked room for ${input.guestName}.`);
        }}
        onUpdateBooking={async (bookingId, roomId, updates) => {
          await updateActiveBooking(bookingId, roomId, updates);
          notify('Reservation updated.');
        }}
        onToggleDiscount={async (bookingId, enabled) => {
          await toggleBookingSeniorPwdDiscount(bookingId, enabled);
          notify(
            enabled
              ? 'Applied Senior Citizen / PWD 20% discount.'
              : 'Removed Senior Citizen / PWD discount.'
          );
        }}
        onCloseBooking={async (bookingId, roomId, status) => {
          await closeBooking(bookingId, roomId, status);
          notify(
            status === 'checked_out'
              ? 'Guest checked out — room is now available.'
              : 'Reservation cancelled — room is now available.'
          );
        }}
        onSetMaintenance={async (room, note) => {
          await setRoomMaintenance(room, note);
          notify(`Room ${room.roomNumber} marked under maintenance.`);
        }}
        onMarkAvailable={async (roomId) => {
          await markRoomAvailable(roomId);
          notify('Room marked available.');
        }}
        onEditRoom={(room) => {
          if (!isHeadAdmin) return;
          setEditingRoom(room);
          setRoomFormOpen(true);
        }}
        onDeleteRoom={async (roomId) => {
          if (!isHeadAdmin) {
            throw new Error('Only the Head Admin can remove rooms.');
          }
          await deleteRoom(roomId);
          notify('Room removed.');
        }}
        onChargeFoodToRoom={(booking) => {
          setSellItemPreset(null);
          setSellBookingPreset(booking);
          setSellModalOpen(true);
        }}
      />

      {/* Modals */}
      <BookingModal
        open={bookingModalOpen}
        availableRooms={availableRooms}
        onClose={() => setBookingModalOpen(false)}
        onSubmit={async (input) => {
          await createBooking(input);
          notify(
            input.initialStatus === 'pending'
              ? `Saved pending request for ${input.guestName}.`
              : `Booking confirmed for ${input.guestName}.`
          );
        }}
      />

      <RoomFormModal
        open={roomFormOpen}
        editingRoom={editingRoom}
        isHeadAdmin={isHeadAdmin}
        onClose={() => setRoomFormOpen(false)}
        onSubmit={handleSaveRoom}
      />

      <FoodItemModal
        open={foodFormOpen}
        editingItem={editingFood}
        isHeadAdmin={isHeadAdmin}
        onClose={() => setFoodFormOpen(false)}
        onSubmit={handleSaveFood}
        onDelete={async (id) => {
          if (!isHeadAdmin) {
            throw new Error('Only the Head Admin can remove snacks or drinks.');
          }
          await deleteFoodItem(id);
          notify('Item deleted.');
        }}
      />

      <SellFoodModal
        open={sellModalOpen}
        preselectedItem={sellItemPreset}
        preselectedBooking={sellBookingPreset}
        foodItems={foodItems}
        activeBookings={activeBookings}
        onClose={() => setSellModalOpen(false)}
        onSell={async (input) => {
          await recordFoodSale(input);
          notify(
            input.chargeType === 'room'
              ? 'Food sale charged to room folio.'
              : 'Counter food sale recorded.'
          );
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BookifyConsole />
    </ErrorBoundary>
  );
}
