"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  SeatingTable,
  FoodItem,
  CanteenOrder,
  TableBooking,
  InventoryItem,
  Supplier,
  CanteenCustomer,
  initialSuppliers,
  initialInventory,
  initialCustomers
} from "@/data/canteen";
import { autoPrintReceipt } from "@/lib/printReceipt";
import {
  formatKampalaDate,
  formatKampalaTime,
  getLiveTerminalClockString
} from "@/lib/dateUtils";
import {
  db,
  addToSyncQueue,
  useOfflineStatus,
  useOfflineMenu,
  useOfflineTables,
  useOfflineOrder,
  useOfflineOrders,
} from "@/lib/offline";
import {
  useOrders,
  useUpdateOrderStatus,
  useRecordPayment,
  useBookings,
  useAddBooking,
  useUpdateBooking,
  useCustomers,
  useAddCustomer,
  useUpdateTable,
  useAddMenuItem,
  useEditMenuItem,
  useCategories,
  useAddCategory,
  useCancelOrder,
} from "@/lib/api/canteen";
import axios from "axios";
import { staffApiClient, resetStaffSession, resetAdminSession } from "@/lib/apiClient";
import { setStaffTokens, clearStaffTokens, getAdminAccessToken, setAdminTokens } from "@/lib/authStorage";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5001/api";

export type POSRole = "manager" | "receptionist" | "cashier" | "kitchen";
export type POSTab =
  | "dashboard"
  | "pos"
  | "orders"
  | "tables"
  | "bookings"
  | "menu"
  | "inventory"
  | "requisitions"
  | "customers"
  | "kitchen"
  | "reports"
  | "settings";

export interface PosSession {
  isOpen: boolean;
  openingCash: number;
  startTime: string;
  cashierName: string;
}

export interface AuthToastNotification {
  message: string;
  type: "admin" | "staff" | "info";
}

interface CanteenContextType {
  currentRole: POSRole | null;
  isLoggedIn: boolean;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => void;
  activeTab: POSTab;
  setActiveTab: (tab: POSTab) => void;
  authToast: AuthToastNotification | null;
  setAuthToast: React.Dispatch<React.SetStateAction<AuthToastNotification | null>>;
  authType: "admin" | "staff" | null;
  isAdminMode: boolean;
  loginAsManager: (email: string, password: string) => Promise<boolean>;

  // Core Data
  tables: SeatingTable[];
  setTables: React.Dispatch<React.SetStateAction<SeatingTable[]>>;
  menu: FoodItem[];
  setMenu: React.Dispatch<React.SetStateAction<FoodItem[]>>;
  orders: CanteenOrder[];
  setOrders: React.Dispatch<React.SetStateAction<CanteenOrder[]>>;
  bookings: TableBooking[];
  setBookings: React.Dispatch<React.SetStateAction<TableBooking[]>>;
  inventory: InventoryItem[];
  setInventory: React.Dispatch<React.SetStateAction<InventoryItem[]>>;
  suppliers: Supplier[];
  setSuppliers: React.Dispatch<React.SetStateAction<Supplier[]>>;
  customers: CanteenCustomer[];
  setCustomers: React.Dispatch<React.SetStateAction<CanteenCustomer[]>>;
  wasteLogs: any[];
  setWasteLogs: React.Dispatch<React.SetStateAction<any[]>>;

  // UI / Global
  refreshKey: number;
  setRefreshKey: React.Dispatch<React.SetStateAction<number>>;
  showNotifications: boolean;
  setShowNotifications: React.Dispatch<React.SetStateAction<boolean>>;
  notifications: any[];
  setNotifications: React.Dispatch<React.SetStateAction<any[]>>;
  globalSearch: string;
  setGlobalSearch: React.Dispatch<React.SetStateAction<string>>;
  dateTime: string;

  // Modals / Overlays
  selectedOrder: CanteenOrder | null;
  setSelectedOrder: React.Dispatch<React.SetStateAction<CanteenOrder | null>>;
  receiptOrder: CanteenOrder | null;
  setReceiptOrder: React.Dispatch<React.SetStateAction<CanteenOrder | null>>;
  showAddTableModal: boolean;
  setShowAddTableModal: React.Dispatch<React.SetStateAction<boolean>>;
  showAddMenuModal: boolean;
  setShowAddMenuModal: React.Dispatch<React.SetStateAction<boolean>>;
  showBookingModal: boolean;
  setShowBookingModal: React.Dispatch<React.SetStateAction<boolean>>;
  showWasteModal: boolean;
  setShowWasteModal: React.Dispatch<React.SetStateAction<boolean>>;

  // POS State
  posCategory: string;
  setPosCategory: React.Dispatch<React.SetStateAction<string>>;
  posSearch: string;
  setPosSearch: React.Dispatch<React.SetStateAction<string>>;
  cart: { item: FoodItem; qty: number; notes?: string }[];
  setCart: React.Dispatch<React.SetStateAction<{ item: FoodItem; qty: number; notes?: string }[]>>;
  posSelectedTable: string;
  setPosSelectedTable: React.Dispatch<React.SetStateAction<string>>;
  posCustomerName: string;
  setPosCustomerName: React.Dispatch<React.SetStateAction<string>>;
  posCustomerPhone: string;
  setPosCustomerPhone: React.Dispatch<React.SetStateAction<string>>;
  posDiscount: number;
  setPosDiscount: React.Dispatch<React.SetStateAction<number>>;
  posOrderNote: string;
  setPosOrderNote: React.Dispatch<React.SetStateAction<string>>;
  posPaymentMethod: "CASH" | "UPI" | "CARD";
  setPosPaymentMethod: React.Dispatch<React.SetStateAction<"CASH" | "UPI" | "CARD">>;

  // Handlers
  handleRoleChange: (role: POSRole) => void;
  handleAddToCart: (item: FoodItem) => void;
  handleUpdateCartQty: (itemId: string, delta: number) => void;
  handleSetCartQty: (itemId: string, qty: number) => void;
  handleUpdateItemNote: (itemId: string, note: string) => void;
  handlePosCheckout: (isPaymentProcessed: boolean) => void;
  isCheckingOut: boolean;
  handleUpdateOrderStatus: (orderId: string, nextStatus: CanteenOrder["status"]) => void;
  handleRecordOrderPayment: (orderId: string, paymentMethod: "CASH" | "UPI" | "CARD") => Promise<boolean>;
  handleUpdateTableStatus: (tableId: string, status: SeatingTable["status"]) => void;
  handleCreateBooking: (e: React.FormEvent<HTMLFormElement>) => void;
  handleSeatBooking: (bookingId: string) => void;
  handleCancelBooking: (bookingId: string) => void;
  getTodaySales: () => number;
  getTodayOrdersCount: () => number;
  getActiveTablesCount: () => number;
  getUpcomingBookingsCount: () => number;
  getAverageOrderValue: () => number;
  getInventoryAlertsCount: () => number;
  posSession: PosSession | null;
  openPosSession: (openingCash: number) => void;
  closePosSession: () => void;
  saveState: (key: string, data: any) => void;
  handleCreateMenuItem: (newItem: {
    name: string;
    price: number;
    category: FoodItem["category"];
    variety: FoodItem["variety"];
    image_url?: string;
    channel?: 'canteen' | 'e-com' | 'both';
  }) => void;
  handleUpdateMenuItem: (id: string, updates: {
    name?: string;
    price?: number;
    category?: FoodItem["category"];
    variety?: FoodItem["variety"];
    image_url?: string;
    channel?: 'canteen' | 'e-com' | 'both';
    available?: boolean;
  }) => void;
  categories: any[];
  showAddCategoryModal: boolean;
  setShowAddCategoryModal: React.Dispatch<React.SetStateAction<boolean>>;
  handleCreateCategory: (payload: { name: string }) => void;
  handleDeleteOrder: (orderId: string) => Promise<boolean>;
  handleBulkDeleteOrders: (orderIds: string[]) => Promise<boolean>;
}

const CanteenContext = createContext<CanteenContextType | undefined>(undefined);

export function CanteenProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  // Authentication State
  // ⚡ Lazy initialisers read localStorage SYNCHRONOUSLY on first render so
  //    the auth guard in layout.tsx sees the correct state immediately —
  //    preventing the flash-redirect to the login page on refresh.
  const [currentRole, setCurrentRole] = useState<POSRole | null>(() => {
    if (typeof window === "undefined") return null;
    const role = localStorage.getItem("canteen_role") as POSRole | null;
    // Super-admin gets manager access by default
    if (!role && !!localStorage.getItem("admin_access_token")) return "manager";
    return role;
  });
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const staffLoggedIn = localStorage.getItem("canteen_is_logged_in") === "true";
    // Super-admin / module-admin with admin_access_token can access POS
    const adminLoggedIn = !!localStorage.getItem("admin_access_token");
    return staffLoggedIn || adminLoggedIn;
  });
  const [authType, setAuthType] = useState<"admin" | "staff" | null>(() => {
    if (typeof window === "undefined") return null;
    const staffToken = localStorage.getItem("canteen_staff_access_token");
    if (staffToken) return "staff";
    const adminToken = localStorage.getItem("admin_access_token");
    if (adminToken) return "admin";
    return null;
  });
  const isAdminMode = authType === "admin";
  const [activeTab, setActiveTab] = useState<POSTab>("dashboard");
  const [authToast, setAuthToast] = useState<AuthToastNotification | null>(null);

  // Core Data States
  const [tables, setTables] = useState<SeatingTable[]>([]);
  const [menu, setMenu] = useState<FoodItem[]>([]);
  const [orders, setOrders] = useState<CanteenOrder[]>([]);
  const [bookings, setBookings] = useState<TableBooking[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [customers, setCustomers] = useState<CanteenCustomer[]>([]);
  const [wasteLogs, setWasteLogs] = useState<any[]>([]);

  // ─── API Query & Offline Hooks ──────────────────────────────────────────────
  const { data: apiMenu } = useOfflineMenu({ channel: 'canteen' }, { enabled: isLoggedIn });
  const { data: apiTables } = useOfflineTables(undefined, { enabled: isLoggedIn });
  const { data: apiOrders } = useOfflineOrders(undefined, { enabled: isLoggedIn });
  const { data: apiBookings } = useBookings(undefined, { enabled: isLoggedIn });
  const { data: apiCustomers } = useCustomers(undefined, { enabled: isLoggedIn });
  const { data: apiCategories } = useCategories({ enabled: isLoggedIn });

  // Map API Menu Catalog to FoodItem[]
  useEffect(() => {
    if (apiMenu) {
      const mappedMenu: FoodItem[] = apiMenu.map((m) => ({
        id: m.id,
        name: m.name,
        price: m.price,
        category: m.category,
        variety: m.variety,
        available: !!m.available,
        image: m.image_url ?? undefined,
      }));
      setMenu(mappedMenu);
    }
  }, [apiMenu]);

  // Map API Tables Layout to SeatingTable[]
  useEffect(() => {
    if (apiTables) {
      const mappedTables: SeatingTable[] = apiTables.map((t) => {
        let occupiedMins = "";
        if (t.occupied_since) {
          const diffMs = Date.now() - new Date(t.occupied_since).getTime();
          occupiedMins = `${Math.max(0, Math.floor(diffMs / 60000))} mins`;
        }
        return {
          id: t.id,
          name: t.name,
          capacity: t.capacity,
          status: t.status,
          currentBill: t.current_bill,
          occupiedDuration: t.status === "OCCUPIED" ? occupiedMins : undefined,
        };
      });
      setTables(mappedTables);
    }
  }, [apiTables]);

  // Map API Orders Register to CanteenOrder[]
  useEffect(() => {
    if (apiOrders) {
      try {
        const mappedOrders: CanteenOrder[] = apiOrders.map((o) => {
          let orderDate = new Date();
          if (o.ordered_at) {
            const raw = typeof o.ordered_at === 'string' ? o.ordered_at.trim() : o.ordered_at;
            let parsed: Date;
            if (typeof raw === 'string') {
              const hasTz = /Z|[+-]\d{2}:\d{2}$/.test(raw);
              const iso = raw.replace(' ', 'T') + (hasTz ? '' : '+03:00');
              parsed = new Date(iso);
            } else {
              parsed = new Date(raw);
            }
            if (!isNaN(parsed.getTime())) {
              orderDate = parsed;
            }
          }

          const formattedTimestamp = formatKampalaTime(orderDate);
          const formattedDate = formatKampalaDate(orderDate);

          return {
            id: o.id,
            tokenNumber: o.token_number,
            customerName: o.customer_name || "Guest Devotee",
            customerPhone: o.customer_phone ?? "N/A",
            tableName: o.table_name || "Counter Walk-in",
            items: Array.isArray(o.items)
              ? o.items.map((item) => ({
                  item: {
                    id: item.menu_item_id,
                    name: item.item_name,
                    price: Number(item.item_price) || 0,
                    category: "Mains",
                    variety: "Regular",
                    available: true,
                  },
                  qty: Number(item.quantity) || 1,
                  notes: item.cooking_notes ?? undefined,
                }))
              : [],
            subtotal: Number(o.subtotal) || 0,
            tax: Number(o.tax_amount) || 0,
            serviceCharge: Number(o.service_charge) || 0,
            discount: Number(o.discount_amount) || 0,
            total: Number(o.total_amount) || 0,
            paymentMethod: o.payment_method,
            paymentStatus:
              o.payment_status === "PAID"
                ? "PAID"
                : o.payment_status === "REFUNDED"
                ? "REFUNDED"
                : "PENDING",
            status: o.order_status,
            timestamp: formattedTimestamp,
            date: formattedDate,
            createdAtMs: orderDate.getTime(),
            orderedAt: orderDate.toISOString(),
            notes: o.notes ?? undefined,
          };
        });
        setOrders(mappedOrders);
      } catch (err) {
        console.error("❌ Error mapping apiOrders in CanteenContext:", err);
      }
    }
  }, [apiOrders]);

  // Map API Bookings Calendar to TableBooking[]
  useEffect(() => {
    if (apiBookings) {
      const mappedBookings: TableBooking[] = apiBookings.map((b) => {
        const matchingTable = tables.find((t) => t.id === b.table_id);
        return {
          id: b.id,
          customerName: b.customer_name,
          customerPhone: b.customer_phone,
          tableId: b.table_id,
          tableName: matchingTable ? matchingTable.name : "Table Assigned",
          time: b.booking_time,
          date: b.booking_date,
          partySize: b.party_size,
          status: b.status === "SEATED" ? "SEATED" : b.status === "CANCELLED" ? "CANCELLED" : "CONFIRMED",
        };
      });
      setBookings(mappedBookings);
    }
  }, [apiBookings, tables]);

  // Map API Customer CRM to CanteenCustomer[]
  useEffect(() => {
    if (apiCustomers?.data) {
      const mappedCustomers: CanteenCustomer[] = apiCustomers.data.map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        totalOrders: c.total_orders,
        totalSpent: c.total_spent,
        lastVisit: c.last_visit ? new Date(c.last_visit).toISOString().split("T")[0] : "Never",
      }));
      setCustomers(mappedCustomers);
    }
  }, [apiCustomers]);

  // ─── API & Offline Mutations ────────────────────────────────────────────────
  const { isOffline } = useOfflineStatus();
  const { placeOrder: apiPlaceOrder } = useOfflineOrder();
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const { mutate: apiUpdateOrderStatus } = useUpdateOrderStatus();
  const { mutateAsync: apiRecordPayment } = useRecordPayment();
  const { mutate: apiUpdateTable } = useUpdateTable();
  const { mutate: apiAddBooking } = useAddBooking();
  const { mutate: apiUpdateBooking } = useUpdateBooking();
  const { mutate: apiAddCustomer } = useAddCustomer();
  const { mutate: apiAddMenuItem } = useAddMenuItem();
  const { mutate: apiEditMenuItem } = useEditMenuItem();
  const { mutate: apiAddCategory } = useAddCategory();
  const { mutateAsync: apiCancelOrder } = useCancelOrder();

  // UI / Global States
  const [refreshKey, setRefreshKey] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [globalSearch, setGlobalSearch] = useState("");
  const [dateTime, setDateTime] = useState<string>("");

  // Modal / Selection States
  const [selectedOrder, setSelectedOrder] = useState<CanteenOrder | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<CanteenOrder | null>(null);
  const [showAddTableModal, setShowAddTableModal] = useState(false);
  const [showAddMenuModal, setShowAddMenuModal] = useState(false);
  const [showAddCategoryModal, setShowAddCategoryModal] = useState(false);
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [showWasteModal, setShowWasteModal] = useState(false);
  const [categories, setCategories] = useState<any[]>([]);

  useEffect(() => {
    if (apiCategories) {
      setCategories(apiCategories);
    }
  }, [apiCategories]);

  const [posSession, setPosSession] = useState<PosSession | null>(null);

  // POS State
  const [posCategory, setPosCategory] = useState<string>("All");
  const [posSearch, setPosSearch] = useState("");
  const [cart, setCart] = useState<{ item: FoodItem; qty: number; notes?: string }[]>([]);
  const [posSelectedTable, setPosSelectedTable] = useState<string>("");
  const [posCustomerName, setPosCustomerName] = useState("");
  const [posCustomerPhone, setPosCustomerPhone] = useState("");
  const [posDiscount, setPosDiscount] = useState<number>(0);
  const [posOrderNote, setPosOrderNote] = useState("");
  const [posPaymentMethod, setPosPaymentMethod] = useState<"CASH" | "UPI" | "CARD">("CASH");

  // Load static elements or non-REST states on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const getOrSet = (key: string, initialData: any) => {
        const stored = localStorage.getItem(key);
        if (!stored) {
          localStorage.setItem(key, JSON.stringify(initialData));
          return initialData;
        }
        try {
          return JSON.parse(stored);
        } catch (e) {
          localStorage.setItem(key, JSON.stringify(initialData));
          return initialData;
        }
      };

      setInventory(getOrSet("canteen_inventory", initialInventory));
      setSuppliers(getOrSet("canteen_suppliers", initialSuppliers));
      setWasteLogs(getOrSet("canteen_wastelogs", [
        { id: "w-1", name: "Fresh Milk", qty: 3, unit: "Litre", cost: 150, reason: "Soured/Expired", date: "2026-07-03" },
        { id: "w-2", name: "Premium Paneer", qty: 1.5, unit: "kg", cost: 270, reason: "Spoiled by power outage", date: "2026-07-02" }
      ]));

      // Pre-seed some default alert lists
      setNotifications([
        { id: 1, title: "Low Stock Alert", message: "Premium Paneer is below minimum levels (14kg left)", type: "warning", read: false },
        { id: 2, title: "Upcoming Reservation", message: "Pankaj Shah (6 guests) arriving at 02:30 PM", type: "info", read: false },
        { id: 3, title: "New KDS Order", message: "Token TK-2042 sent to kitchen queue", type: "success", read: true }
      ]);

      // POS session recovery
      const storedSession = localStorage.getItem("canteen_pos_session");
      if (storedSession) {
        try {
          setPosSession(JSON.parse(storedSession));
        } catch (e) {
          localStorage.removeItem("canteen_pos_session");
        }
      }

      // ── Session recovery is now handled by lazy useState initialisers ──
      // No async recovery needed here; isLoggedIn / currentRole are already
      // hydrated synchronously before the first render completes.
    }
  }, [refreshKey]);

  // Synchronize clock with East Africa Time (EAT)
  useEffect(() => {
    const updateTime = () => {
      setDateTime(getLiveTerminalClockString());
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Save to localStorage helper
  const saveState = (key: string, data: any) => {
    if (typeof window !== "undefined") {
      localStorage.setItem(key, JSON.stringify(data));
    }
  };

  const login = async (email: string, password: string): Promise<boolean> => {
    const cleanEmail = email.trim().toLowerCase();

    // 1. Attempt Canteen Staff login
    try {
      const response = await axios.post(`${BASE_URL}/canteen/auth/login`, {
        email: cleanEmail,
        password,
      });

      if (response.data && response.data.data) {
        const { accessToken, refreshToken, staff } = response.data.data;

        // Store tokens & reset session guards
        setStaffTokens(accessToken, refreshToken);
        resetStaffSession();

        // Update context states
        setIsLoggedIn(true);
        setCurrentRole(staff.assignedRole);
        setAuthType("staff");

        // Save local storage indicators
        localStorage.setItem("canteen_is_logged_in", "true");
        localStorage.setItem("canteen_role", staff.assignedRole);
        localStorage.setItem("canteen_user_name", staff.name);
        localStorage.setItem("canteen_user_email", staff.email);
        localStorage.setItem(
          "canteen_active_staff",
          JSON.stringify({
            id: `staff-${staff.id}`,
            name: staff.name,
            email: staff.email,
            assignedRole: staff.assignedRole,
            isAdmin: false,
            createdAt: new Date().toISOString().split("T")[0],
          })
        );

        setAuthToast({
          message: `👨‍💼 Welcome ${staff.name} (${staff.assignedRole.toUpperCase()}) — Terminal Active`,
          type: "staff",
        });

        // Auto-set the initial landing route path based on roles
        let targetPath = "/canteenPOS/dashboard";
        if (staff.assignedRole === "kitchen") {
          targetPath = "/canteenPOS/kitchen";
          setActiveTab("kitchen");
        } else if (staff.assignedRole === "receptionist" || staff.assignedRole === "cashier") {
          targetPath = "/canteenPOS/pos";
          setActiveTab("pos");
        } else {
          setActiveTab("dashboard");
        }
        router.push(targetPath);
        return true;
      }
    } catch (staffErr) {
      console.log("[Staff login failed, attempting Admin POS fallback login...]");
    }

    // 2. Fallback: Attempt Administrator login
    try {
      const adminResponse = await axios.post(`${BASE_URL}/auth/login`, {
        email: cleanEmail,
        password,
      });

      if (adminResponse.data && adminResponse.data.data) {
        const { accessToken, refreshToken, admin } = adminResponse.data.data;

        setAdminTokens(accessToken, refreshToken);
        resetAdminSession();
        resetStaffSession();

        setIsLoggedIn(true);
        setCurrentRole("manager");
        setAuthType("admin");

        const adminName = admin.name || admin.fullName || "Administrator";
        localStorage.setItem("canteen_is_logged_in", "true");
        localStorage.setItem("canteen_role", "manager");
        localStorage.setItem("canteen_user_name", adminName);
        localStorage.setItem("canteen_user_email", admin.email);
        localStorage.setItem(
          "canteen_active_staff",
          JSON.stringify({
            id: `admin-${admin.id}`,
            name: adminName,
            email: admin.email,
            assignedRole: "manager",
            isAdmin: true,
            createdAt: new Date().toISOString().split("T")[0],
          })
        );

        setAuthToast({
          message: `👑 Logged in as Administrator (${adminName}) — Admin Terminal Mode Active`,
          type: "admin",
        });

        setActiveTab("dashboard");
        router.push("/canteenPOS/dashboard");
        return true;
      }
    } catch (adminErr) {
      console.error("[Admin fallback login failed]", adminErr);
    }

    return false;
  };

  const loginAsManager = async (email: string, password: string): Promise<boolean> => {
    const cleanEmail = email.trim().toLowerCase();
    try {
      const response = await axios.post(`${BASE_URL}/canteen/auth/login`, {
        email: cleanEmail,
        password,
      });

      if (response.data && response.data.data) {
        const { accessToken, refreshToken, staff } = response.data.data;

        setStaffTokens(accessToken, refreshToken);
        resetStaffSession();

        setIsLoggedIn(true);
        setCurrentRole(staff.assignedRole);
        setAuthType("staff");

        localStorage.setItem("canteen_is_logged_in", "true");
        localStorage.setItem("canteen_role", staff.assignedRole);
        localStorage.setItem("canteen_user_name", staff.name);
        localStorage.setItem("canteen_user_email", staff.email);
        localStorage.setItem(
          "canteen_active_staff",
          JSON.stringify({
            id: `staff-${staff.id}`,
            name: staff.name,
            email: staff.email,
            assignedRole: staff.assignedRole,
            isAdmin: false,
            createdAt: new Date().toISOString().split("T")[0],
          })
        );

        setAuthToast({
          message: `👨‍💼 Switched to Canteen Manager (${staff.name}) — Full Store Requisitions Unlocked`,
          type: "staff",
        });

        return true;
      }
    } catch (err) {
      console.error("[Manager login failed]", err);
    }
    return false;
  };

  const logout = () => {
    setIsLoggedIn(false);
    setCurrentRole(null);
    setAuthType(null);
    clearStaffTokens();
    resetStaffSession();
    setAuthToast(null);

    if (typeof window !== "undefined") {
      localStorage.removeItem("canteen_pos_session");
      localStorage.removeItem("canteen_active_staff");
      localStorage.removeItem("canteen_is_logged_in");
      localStorage.removeItem("canteen_role");
      localStorage.removeItem("canteen_user_name");
      localStorage.removeItem("canteen_user_email");
    }

    router.push("/canteenPOS");
  };

  // Switch tabs (routes) manually
  const handleRoleChange = (role: POSRole) => {
    setCurrentRole(role);
    localStorage.setItem("canteen_role", role);
    let targetPath = "/canteenPOS/dashboard";
    if (role === "kitchen") {
      targetPath = "/canteenPOS/kitchen";
      setActiveTab("kitchen");
    } else if (role === "receptionist" || role === "cashier") {
      targetPath = "/canteenPOS/pos";
      setActiveTab("pos");
    } else {
      setActiveTab("dashboard");
    }
    router.push(targetPath);
  };

  // --- ACTIONS ---
  const handleAddToCart = (item: FoodItem) => {
    const existing = cart.find((c) => c.item.id === item.id);
    if (existing) {
      setCart(cart.map((c) => (c.item.id === item.id ? { ...c, qty: c.qty + 1 } : c)));
    } else {
      setCart([...cart, { item, qty: 1 }]);
    }
  };

  const handleUpdateCartQty = (itemId: string, delta: number) => {
    setCart(
      cart
        .map((c) => {
          if (c.item.id === itemId) {
            const nextQty = c.qty + delta;
            return { ...c, qty: nextQty };
          }
          return c;
        })
        .filter((c) => c.qty > 0)
    );
  };


  const handleSetCartQty = (itemId: string, qty: number) => {
    setCart(
      cart
        .map((c) => (c.item.id === itemId ? { ...c, qty: Math.max(0, qty) } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const handleUpdateItemNote = (itemId: string, note: string) => {
    setCart(cart.map((c) => (c.item.id === itemId ? { ...c, notes: note } : c)));
  };

  const handlePosCheckout = (isPaymentProcessed: boolean) => {
    if (isCheckingOut) return;
    if (cart.length === 0) {
      alert("Please add items to cart.");
      return;
    }

    const subtotal = cart.reduce((sum, c) => sum + c.item.price * c.qty, 0);
    const discount = Number(posDiscount) || 0;
    const total = Math.max(0, subtotal - discount);

    const localOrderId = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "ord-" + Date.now();
    const tokenNum = "TK-" + Math.floor(2000 + Math.random() * 8000);
    const now = new Date();
    const dateToday = formatKampalaDate(now);
    const timeNow = formatKampalaTime(now);

    let allocatedTableName = "Counter Walk-in";
    if (posSelectedTable) {
      const tbl = tables.find((t) => t.id === posSelectedTable);
      if (tbl) allocatedTableName = tbl.name;
    }

    const currentCart = [...cart];
    const customerName = posCustomerName.trim() || "Guest Devotee";
    const customerPhone = posCustomerPhone.trim() || "N/A";
    const tableId = posSelectedTable || null;
    const orderNotes = posOrderNote || null;
    // Every order placed via "Pay and gen token" stores the real payment method as PAID
    const paymentMethod: "CASH" | "UPI" | "CARD" =
      posPaymentMethod === "CASH" || posPaymentMethod === "UPI" || posPaymentMethod === "CARD"
        ? posPaymentMethod
        : "CASH";
    const paymentStatus = "PAID" as const;

    // 1. PREPARE ORDER OBJECT (print & commit only after DB / IndexedDB confirms)
    const newOrder: CanteenOrder = {
      id: localOrderId,
      tokenNumber: tokenNum,
      customerName: customerName,
      customerPhone: customerPhone,
      tableName: allocatedTableName,
      items: currentCart,
      subtotal,
      tax: 0,
      serviceCharge: 0,
      discount,
      total,
      paymentMethod,
      paymentStatus,
      status: "NEW",
      timestamp: timeNow,
      date: dateToday,
      createdAtMs: now.getTime(),
      orderedAt: now.toISOString(),
      notes: orderNotes || undefined,
    };

    const apiOrderItems = currentCart.map((c) => ({
      menu_item_id: c.item.id,
      item_name: c.item.name,
      item_price: c.item.price,
      quantity: c.qty,
      line_total: c.item.price * c.qty,
      cooking_notes: c.notes ?? null,
    }));

    // 2. PAUSE WITH LOADING SKELETON UNTIL ORDER IS SAVED (DB or offline IndexedDB)
    setIsCheckingOut(true);

    apiPlaceOrder({
      customer_name: customerName,
      customer_phone: customerPhone === "N/A" ? null : customerPhone,
      table_id: tableId,
      table_name: allocatedTableName,
      items: apiOrderItems,
      subtotal,
      tax_amount: 0,
      service_charge: 0,
      discount_amount: discount,
      total_amount: total,
      payment_method: paymentMethod,
      payment_status: paymentStatus,
      order_status: "NEW",
      notes: orderNotes,
    })
      .then(({ id }) => {
        const confirmedOrder: CanteenOrder = {
          ...newOrder,
          id: id || localOrderId,
        };

        // 3. UPDATE LOCAL STATE ONLY AFTER SAVE SUCCEEDS
        setOrders((prev) => [confirmedOrder, ...prev]);

        if (tableId) {
          setTables((prev) =>
            prev.map((t) =>
              t.id === tableId
                ? {
                    ...t,
                    status: "OCCUPIED" as const,
                    currentBill: total,
                    occupiedDuration: "0 mins",
                  }
                : t
            )
          );
        }

        if (customerPhone && customerPhone !== "N/A") {
          const existCust = customers.find((c) => c.phone === customerPhone);
          if (!existCust) {
            const newCust: CanteenCustomer = {
              id: "cust-" + Date.now(),
              name: customerName,
              phone: customerPhone,
              totalOrders: 1,
              totalSpent: total,
              lastVisit: dateToday,
            };
            setCustomers((prev) => [...prev, newCust]);

            apiAddCustomer({
              name: customerName,
              phone: customerPhone,
              customer_type: "Regular",
            });
          }
        }

        // 4. RESET CART & INPUTS
        setCart([]);
        setPosCustomerName("");
        setPosCustomerPhone("");
        setPosSelectedTable("");
        setPosDiscount(0);
        setPosOrderNote("");
        setPosPaymentMethod("CASH");

        // 5. NOTIFICATION
        const newNotif = {
          id: Date.now(),
          title: "New Order Placed",
          message: `Token ${tokenNum} generated for ${allocatedTableName}. Total: UGX ${total}`,
          type: "success" as const,
          read: false,
        };
        setNotifications((prev) => [newNotif, ...prev]);

        // 6. SHOW & PRINT RECEIPT ONLY AFTER SAVE SUCCEEDS
        setReceiptOrder(confirmedOrder);
        autoPrintReceipt(confirmedOrder);
      })
      .catch((err) => {
        const errorMsg = err?.message || "Server rejected the order";
        console.error("[POS Checkout] Order failed and was NOT saved:", errorMsg, err);

        // Cart stays intact and no receipt is printed so the cashier can fix and retry
        setNotifications((prev) => [
          {
            id: Date.now(),
            title: "Order Failed — Not Saved",
            message: `Token ${tokenNum} (${allocatedTableName}) was NOT saved: ${errorMsg}`,
            type: "warning" as const,
            read: false,
          },
          ...prev,
        ]);

        alert(
          `Order NOT saved to database.\nReason: ${errorMsg}\n\nNo receipt was printed and your cart is still intact. Please fix the issue and try again.`
        );
      })
      .finally(() => {
        setIsCheckingOut(false);
      });
  };

  const handleUpdateOrderStatus = (orderId: string, nextStatus: CanteenOrder["status"]) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    const shouldMarkRefunded =
      nextStatus === "CANCELLED" && targetOrder?.paymentStatus === "PAID";

    // Optimistic local state update
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: nextStatus,
              ...(shouldMarkRefunded ? { paymentStatus: "REFUNDED" as const } : {}),
            }
          : o
      )
    );

    if (isOffline) {
      db.local_orders
        .update(orderId, {
          order_status: nextStatus,
          ...(shouldMarkRefunded ? { payment_status: "REFUNDED" as const } : {}),
        })
        .catch(() => {});
      addToSyncQueue("UPDATE_ORDER_STATUS", { id: orderId, status: nextStatus }).catch((err) => {
        console.error("[Offline] Failed to queue UPDATE_ORDER_STATUS:", err);
      });
      return;
    }

    // Trigger API mutation
    apiUpdateOrderStatus({ id: orderId, status: nextStatus });
  };

  const handleRecordOrderPayment = async (
    orderId: string,
    paymentMethod: "CASH" | "UPI" | "CARD"
  ): Promise<boolean> => {
    const previousOrder = orders.find((o) => o.id === orderId);
    if (!previousOrder) return false;

    // Optimistic local state update
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, paymentStatus: "PAID" as const, paymentMethod } : o
      )
    );

    if (isOffline) {
      try {
        await db.local_orders.update(orderId, {
          payment_status: "PAID",
          payment_method: paymentMethod,
        });
        await addToSyncQueue("RECORD_PAYMENT", {
          id: orderId,
          payment_method: paymentMethod,
          payment_status: "PAID",
          completed_at: new Date().toISOString(),
        });
        return true;
      } catch (err) {
        console.error("[Offline] Failed to queue RECORD_PAYMENT:", err);
        setOrders((prev) => prev.map((o) => (o.id === orderId ? previousOrder : o)));
        return false;
      }
    }

    try {
      await apiRecordPayment({
        id: orderId,
        payment_method: paymentMethod,
        payment_status: "PAID",
      });
      return true;
    } catch (err) {
      console.error("[handleRecordOrderPayment] Failed to record payment:", err);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? previousOrder : o)));
      return false;
    }
  };

  const handleUpdateTableStatus = (tableId: string, status: SeatingTable["status"]) => {
    // Optimistic local state update
    setTables((prev) =>
      prev.map((t) =>
        t.id === tableId
          ? {
              ...t,
              status,
              currentBill: status === "AVAILABLE" || status === "CLEANING" ? 0 : t.currentBill,
              occupiedDuration: status === "OCCUPIED" ? "1 min" : "",
            }
          : t
      )
    );

    // Trigger API mutation
    apiUpdateTable({
      id: tableId,
      updates: { status },
    });
  };

  const openPosSession = (openingCash: number) => {
    let cashierName = "Canteen Cashier";
    if (typeof window !== "undefined") {
      const activeSession = localStorage.getItem("canteen_active_staff");
      if (activeSession) {
        try {
          cashierName = JSON.parse(activeSession).name || "Canteen Cashier";
        } catch (e) {}
      }
    }

    const session: PosSession = {
      isOpen: true,
      openingCash,
      startTime: new Date().toISOString(),
      cashierName,
    };
    setPosSession(session);
    if (typeof window !== "undefined") {
      localStorage.setItem("canteen_pos_session", JSON.stringify(session));
    }
  };

  const closePosSession = () => {
    setPosSession(null);
    if (typeof window !== "undefined") {
      localStorage.removeItem("canteen_pos_session");
    }
  };

  const handleCreateBooking = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const custName = data.get("customerName") as string;
    const phone = data.get("customerPhone") as string;
    const tId = data.get("tableId") as string;
    const size = Number(data.get("partySize"));
    const time = data.get("time") as string;
    const date = data.get("date") as string;

    const matchedTable = tables.find((t) => t.id === tId);
    const tableName = matchedTable ? matchedTable.name : "Unassigned";

    // Optimistic local state update
    const newBooking: TableBooking = {
      id: "book-" + Date.now(),
      customerName: custName,
      customerPhone: phone,
      tableId: tId,
      tableName,
      time,
      date,
      partySize: size,
      status: "CONFIRMED",
    };
    setBookings((prev) => [...prev, newBooking]);

    // Trigger API mutation
    apiAddBooking({
      customer_name: custName,
      customer_phone: phone,
      table_id: tId,
      booking_date: date,
      booking_time: time + ":00", // Format time to HH:MM:SS matching schema
      party_size: size,
    });

    setShowBookingModal(false);
  };

  const handleSeatBooking = (bookingId: string) => {
    const b = bookings.find((bk) => bk.id === bookingId);
    if (!b) return;

    // Optimistic local state update
    setBookings((prev) => prev.map((bk) => (bk.id === bookingId ? { ...bk, status: "SEATED" as const } : bk)));

    // Trigger API mutation
    apiUpdateBooking({
      id: bookingId,
      updates: { status: "SEATED" },
    });

    // Pre-populate customer details on POS Tab & redirect to POS
    setPosCustomerName(b.customerName);
    setPosCustomerPhone(b.customerPhone);
    setPosSelectedTable(b.tableId);
    setActiveTab("pos");
    router.push("/canteenPOS/pos");
  };

  const handleCancelBooking = (bookingId: string) => {
    const b = bookings.find((bk) => bk.id === bookingId);
    if (!b) return;

    // Optimistic local state update
    setBookings((prev) => prev.map((bk) => (bk.id === bookingId ? { ...bk, status: "CANCELLED" as const } : bk)));

    // Trigger API mutation
    apiUpdateBooking({
      id: bookingId,
      updates: { status: "CANCELLED" },
    });
  };

  const handleCreateMenuItem = (newItem: {
    name: string;
    price: number;
    category: FoodItem["category"];
    variety: FoodItem["variety"];
    image_url?: string;
    channel?: 'canteen' | 'e-com' | 'both';
  }) => {
    // Optimistic local state update
    const newFood: FoodItem = {
      id: "food-" + Date.now(),
      name: newItem.name,
      price: newItem.price,
      category: newItem.category,
      variety: newItem.variety,
      available: true,
      image: newItem.image_url,
      channel: newItem.channel || "canteen"
    };
    const updated = [...menu, newFood];
    setMenu(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("canteen_menu", JSON.stringify(updated));
    }

    // Trigger API mutation
    apiAddMenuItem({
      name: newItem.name,
      price: newItem.price,
      category: newItem.category as any,
      variety: newItem.variety as any,
      available: true,
      image_url: newItem.image_url,
      channel: newItem.channel || "canteen",
    });
  };

  const handleUpdateMenuItem = (id: string, updates: {
    name?: string;
    price?: number;
    category?: FoodItem["category"];
    variety?: FoodItem["variety"];
    image_url?: string;
    channel?: 'canteen' | 'e-com' | 'both';
    available?: boolean;
  }) => {
    // Optimistic local state update
    const updated = menu.map((item) =>
      item.id === id
        ? {
            ...item,
            ...(updates.name && { name: updates.name }),
            ...(updates.price !== undefined && { price: updates.price }),
            ...(updates.category && { category: updates.category }),
            ...(updates.variety && { variety: updates.variety }),
            ...(updates.image_url !== undefined && { image: updates.image_url }),
            ...(updates.channel && { channel: updates.channel }),
            ...(updates.available !== undefined && { available: updates.available }),
          }
        : item
    );
    setMenu(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("canteen_menu", JSON.stringify(updated));
    }

    // Trigger API mutation
    apiEditMenuItem({
      id,
      updates: {
        ...(updates.name && { name: updates.name }),
        ...(updates.price !== undefined && { price: updates.price }),
        ...(updates.category && { category: updates.category as any }),
        ...(updates.variety && { variety: updates.variety as any }),
        ...(updates.image_url !== undefined && { image_url: updates.image_url }),
        ...(updates.channel && { channel: updates.channel }),
        ...(updates.available !== undefined && { available: updates.available }),
      },
    });
  };

  const handleCreateCategory = (payload: { name: string }) => {
    // Optimistic local state update
    const newCat = { id: Date.now(), name: payload.name };
    setCategories((prev) => [...prev, newCat]);

    // Trigger API mutation
    apiAddCategory(
      { name: payload.name },
      {
        onError: () => {
          // Revert on error
          setCategories((prev) => prev.filter((c) => c.name !== payload.name));
          alert("Failed to add category. Please check if it already exists.");
        },
      }
    );
  };

  // --- STATS SELECTORS ---
  // Match server reporting rules: East Africa Time (today only), PAID and not CANCELLED.
  const getTodayPaidOrders = () => {
    const today = formatKampalaDate(new Date());
    return orders.filter(
      (o) =>
        o.date === today &&
        o.paymentStatus === "PAID" &&
        o.status !== "CANCELLED"
    );
  };

  const getTodaySales = () => {
    return getTodayPaidOrders().reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  };

  const getTodayOrdersCount = () => {
    const today = formatKampalaDate(new Date());
    return orders.filter((o) => o.date === today).length;
  };

  const getActiveTablesCount = () => {
    return tables.filter((t) => t.status === "OCCUPIED").length;
  };

  const getUpcomingBookingsCount = () => {
    const today = formatKampalaDate(new Date());
    return bookings.filter((b) => b.date === today && b.status === "CONFIRMED").length;
  };

  const getAverageOrderValue = () => {
    const paidOrders = getTodayPaidOrders();
    if (paidOrders.length === 0) return 0;
    return Math.round(getTodaySales() / paidOrders.length);
  };

  const getInventoryAlertsCount = () => {
    return inventory.filter((i) => i.stock <= i.minStock).length;
  };
  const handleDeleteOrder = async (orderId: string): Promise<boolean> => {
    try {
      await apiCancelOrder(orderId);
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
      return true;
    } catch (err) {
      console.error("[handleDeleteOrder] Failed to delete order:", err);
      alert("Failed to delete order from database.");
      return false;
    }
  };

  const handleBulkDeleteOrders = async (orderIds: string[]): Promise<boolean> => {
    try {
      await Promise.all(orderIds.map((id) => apiCancelOrder(id)));
      setOrders((prev) => prev.filter((o) => !orderIds.includes(o.id)));
      return true;
    } catch (err) {
      console.error("[handleBulkDeleteOrders] Failed to bulk delete orders:", err);
      alert("Failed to bulk delete orders from database.");
      return false;
    }
  };

  return (
    <CanteenContext.Provider
      value={{
        currentRole,
        isLoggedIn,
        login,
        logout,
        activeTab,
        setActiveTab,

        // Core Data
        tables,
        setTables,
        menu,
        setMenu,
        orders,
        setOrders,
        bookings,
        setBookings,
        inventory,
        setInventory,
        suppliers,
        setSuppliers,
        customers,
        setCustomers,
        wasteLogs,
        setWasteLogs,

        // UI / Global
        refreshKey,
        setRefreshKey,
        showNotifications,
        setShowNotifications,
        notifications,
        setNotifications,
        globalSearch,
        setGlobalSearch,
        dateTime,

        // Modals / Overlays
        selectedOrder,
        setSelectedOrder,
        receiptOrder,
        setReceiptOrder,
        showAddTableModal,
        setShowAddTableModal,
        showAddMenuModal,
        setShowAddMenuModal,
        showBookingModal,
        setShowBookingModal,
        showWasteModal,
        setShowWasteModal,

        // POS State
        posCategory,
        setPosCategory,
        posSearch,
        authToast,
        setAuthToast,
        authType,
        isAdminMode,
        loginAsManager,
        setPosSearch,
        cart,
        setCart,
        posSelectedTable,
        setPosSelectedTable,
        posCustomerName,
        setPosCustomerName,
        posCustomerPhone,
        setPosCustomerPhone,
        posDiscount,
        setPosDiscount,
        posOrderNote,
        setPosOrderNote,
        posPaymentMethod,
        setPosPaymentMethod,

        // Handlers
        handleRoleChange,
        handleAddToCart,
        handleUpdateCartQty,
        handleSetCartQty,
        handleUpdateItemNote,
        handlePosCheckout,
        isCheckingOut,
        handleUpdateOrderStatus,
        handleRecordOrderPayment,
        handleUpdateTableStatus,
        handleCreateBooking,
        handleSeatBooking,
        handleCancelBooking,
        getTodaySales,
        getTodayOrdersCount,
        getActiveTablesCount,
        getUpcomingBookingsCount,
        getAverageOrderValue,
        getInventoryAlertsCount,
        posSession,
        openPosSession,
        closePosSession,
        saveState,
        handleCreateMenuItem,
        handleUpdateMenuItem,
        categories,
        showAddCategoryModal,
        setShowAddCategoryModal,
        handleCreateCategory,
        handleDeleteOrder,
        handleBulkDeleteOrders
      }}
    >
      {children}
    </CanteenContext.Provider>
  );
}

export function useCanteen() {
  const context = useContext(CanteenContext);
  if (!context) {
    throw new Error("useCanteen must be used within a CanteenProvider");
  }
  return context;
}
