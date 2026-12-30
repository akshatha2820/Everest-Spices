import {
  LayoutDashboard,
  Package,
  FolderTree,
  Award,
  Sliders,
  Boxes,
  ArrowLeftRight,
  Truck,
  ShoppingCart,
  Users,
  TicketPercent,
  Sparkles,
  Image,
  ReceiptIndianRupee,
  MapPin,
  ShieldCheck,
  KeyRound,
  ScrollText,
  Bell,
  Settings,
  ClipboardList,
  Headset,
  BarChart3,
  UserCog,
  CreditCard,
  FileText,
  CalendarClock,
  Layers,
  ClipboardCheck,
  RotateCcw,
} from 'lucide-react';

export const ADMIN_NAV_GROUPS = [
  {
    id: 'overview',
    label: 'Overview',
    items: [
      { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard.read', end: true },
      { to: '/admin/reports', label: 'Analytics & Reports', icon: BarChart3, permission: 'dashboard.read' },
    ],
  },
  {
    id: 'catalog',
    label: 'Catalog',
    items: [
      { to: '/admin/products', label: 'Products', icon: Package, permission: 'catalog.read' },
      { to: '/admin/categories', label: 'Categories', icon: FolderTree, permission: 'catalog.read' },
      { to: '/admin/brands', label: 'Brands', icon: Award, permission: 'catalog.read' },
      { to: '/admin/attributes', label: 'Variants & Attributes', icon: Sliders, permission: 'catalog.read' },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory & FEFO',
    items: [
      { to: '/admin/inventory', label: 'Stock Overview', icon: Boxes, permission: 'inventory.read', end: true },
      { to: '/admin/batches', label: 'Batch Management', icon: Layers, permission: 'inventory.read' },
      { to: '/admin/expiry', label: 'Expiry Management', icon: CalendarClock, permission: 'inventory.read' },
      { to: '/admin/purchases', label: 'Purchase Orders', icon: ClipboardCheck, permission: 'inventory.read' },
      { to: '/admin/inventory/movements', label: 'Stock Movements', icon: ArrowLeftRight, permission: 'inventory.read' },
      { to: '/admin/suppliers', label: 'Suppliers & Dealers', icon: Truck, permission: 'suppliers.read' },
    ],
  },
  {
    id: 'sales',
    label: 'Sales Operations',
    items: [
      { to: '/admin/orders', label: 'Orders', icon: ShoppingCart, permission: 'orders.read' },
      { to: '/admin/returns', label: 'Returns & Refunds', icon: RotateCcw, permission: 'orders.read' },
      { to: '/admin/deliveries', label: 'Deliveries & Shipments', icon: Truck, permission: 'delivery.read' },
      { to: '/admin/customers', label: 'Customers', icon: Users, permission: 'customers.read' },
      { to: '/admin/support', label: 'Support Tickets', icon: Headset, permission: 'support.read' },
    ],
  },
  {
    id: 'marketing',
    label: 'Marketing & Content',
    items: [
      { to: '/admin/coupons', label: 'Coupons', icon: TicketPercent, permission: 'marketing.read' },
      { to: '/admin/promotions', label: 'Promotions', icon: Sparkles, permission: 'marketing.read' },
      { to: '/admin/banners', label: 'Banners', icon: Image, permission: 'content.read' },
    ],
  },
  {
    id: 'finance',
    label: 'Finance & Shipping',
    items: [
      { to: '/admin/payments', label: 'Payments & Refunds', icon: CreditCard, permission: 'payments.read' },
      { to: '/admin/invoices', label: 'Tax Invoices', icon: FileText, permission: 'invoices.read' },
      { to: '/admin/tax-settings', label: 'Tax & GST Settings', icon: ReceiptIndianRupee, permission: 'tax.read' },
      { to: '/admin/shipping-settings', label: 'Shipping & Pincodes', icon: MapPin, permission: 'shipping.read' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      { to: '/admin/admin-users', label: 'Staff & Users', icon: ShieldCheck, permission: 'admin_users.read' },
      { to: '/admin/roles', label: 'Roles & Permissions', icon: KeyRound, permission: 'admin_users.read' },
      { to: '/admin/staff-tasks', label: 'Staff Tasks & Ops', icon: ClipboardList, permission: 'tasks.manage' },
      { to: '/admin/activity-logs', label: 'Activity Logs', icon: ScrollText, permission: 'audit.read' },
      { to: '/admin/notifications', label: 'Notifications', icon: Bell, permission: 'dashboard.read' },
    ],
  },
  {
    id: 'website',
    label: 'Website',
    items: [
      { to: '/admin/settings', label: 'Website Settings', icon: Settings, permission: 'settings.read' },
    ],
  },
];

export const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
];

export const ROOT_CATEGORY_NAMES = [
  'Blended Spices',
  'Pure Spices',
  'Asafoetida',
  'Exotic Range',
  'Paste',
  'Tasteeto',
  'Eazy Chef',
];

export const STAFF_NAV_GROUPS = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      { to: '/staff', label: 'Staff Dashboard', icon: LayoutDashboard, permission: 'staff_dashboard.read', end: true },
      { to: '/staff/tasks', label: 'My Tasks', icon: ClipboardList, permission: 'tasks.read' },
      { to: '/staff/notifications', label: 'Notifications', icon: Bell, permission: null },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [
      { to: '/staff/orders', label: 'Orders & Packing', icon: ShoppingCart, permission: 'orders.read' },
      { to: '/staff/returns', label: 'Return Handling', icon: RotateCcw, permission: 'orders.read' },
      { to: '/staff/products', label: 'Products', icon: Package, permission: 'catalog.read' },
      { to: '/staff/inventory', label: 'Inventory', icon: Boxes, permission: 'inventory.read', end: true },
      { to: '/staff/batches', label: 'Batches & Expiry', icon: Layers, permission: 'inventory.read' },
      { to: '/staff/inventory/movements', label: 'Stock Movements', icon: ArrowLeftRight, permission: 'inventory.read' },
      { to: '/staff/support', label: 'Customer Support', icon: Headset, permission: 'support.read' },
      { to: '/staff/deliveries', label: 'Deliveries', icon: Truck, permission: 'delivery.read' },
    ],
  },
  {
    id: 'personal',
    label: 'Performance & Account',
    items: [
      { to: '/staff/reports', label: 'Performance & Reports', icon: BarChart3, permission: null },
      { to: '/staff/activity', label: 'My Activity Log', icon: ScrollText, permission: null },
      { to: '/staff/profile', label: 'My Profile', icon: UserCog, permission: null },
    ],
  },
];
