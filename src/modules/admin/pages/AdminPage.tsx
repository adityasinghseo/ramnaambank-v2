import { useState, useEffect } from 'react';
import { Helmet } from 'react-helmet-async';
import { toast } from 'sonner';
import {
  Loader2,
  LogOut,
  Package,
  ShoppingBag,
  FileText,
  CreditCard,
  Plus,
  Pencil,
  Trash2,
  Upload,
  ShieldCheck,
  Eye,
  EyeOff,
  Users,
  Search,
  IndianRupee,
  Download,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Menu,
  X,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import ramnamLogo from '@/assets/ramnam-logo.png';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AdminOrder,
  AdminPost,
  AdminProduct,
  AdminUserProfile,
  adminSignIn,
  adminSignOut,
  deletePost,
  deleteProduct,
  fetchAdminOrders,
  fetchAdminPosts,
  fetchAdminProducts,
  fetchAdminSettings,
  fetchAdminUsers,
  isAdminUser,
  saveAdminSettings,
  updateOrderStatus,
  uploadMedia,
  upsertPost,
  upsertProduct,
} from '../services/adminService';
import { sendOrderStatusEmail } from '@/lib/email';

const slugify = (val: string) =>
  val
    .toLowerCase()
    .replace(/[^\x00-\x7F]+/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || `item-${Date.now()}`;

const emptyProduct: AdminProduct = {
  name: '',
  slug: '',
  english_title: '',
  description: '',
  english_description: '',
  short_description: '',
  price: 0,
  regular_price: 0,
  sale_price: null,
  image_url: '',
  gallery_urls: [],
  category_name: 'Uncategorized',
  category_slug: 'uncategorized',
  stock_status: 'instock',
  status: 'publish',
  sort_order: 999,
};

const emptyPost: AdminPost = {
  title: '',
  slug: '',
  excerpt: '',
  content: '',
  featured_image_url: '',
  author_name: 'Shri Ram Naam Vishwa Bank',
  language: 'hindi',
  status: 'publish',
};

const PAGE_SIZE = 10;

const PaginationBar = ({
  page,
  totalItems,
  onPageChange,
}: {
  page: number;
  totalItems: number;
  onPageChange: (next: number) => void;
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  if (totalItems <= PAGE_SIZE) return null;
  const start = (page - 1) * PAGE_SIZE + 1;
  const end = Math.min(page * PAGE_SIZE, totalItems);
  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t mt-4">
      <p className="text-xs text-gray-500">
        Showing <span className="font-medium text-gray-800">{start}–{end}</span> of{' '}
        <span className="font-medium text-gray-800">{totalItems}</span>
      </p>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="gap-1"
        >
          <ChevronLeft className="h-4 w-4" /> Previous
        </Button>
        <span className="text-xs font-medium px-2">
          Page {page} of {totalPages}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="gap-1"
        >
          Next <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
};

export default function AdminPage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Data state
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [posts, setPosts] = useState<AdminPost[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [users, setUsers] = useState<AdminUserProfile[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Dashboard UI filters
  const [activeTab, setActiveTab] = useState('orders');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [orderNotesDraft, setOrderNotesDraft] = useState<Record<number, string>>({});
  const [priorityDraft, setPriorityDraft] = useState<Record<number, string>>({});
  const [userSearch, setUserSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');

  // Pagination state (10 per page)
  const [ordersPage, setOrdersPage] = useState(1);
  const [usersPage, setUsersPage] = useState(1);
  const [productsPage, setProductsPage] = useState(1);
  const [postsPage, setPostsPage] = useState(1);

  // Razorpay Settings state
  const [razorpayKeyId, setRazorpayKeyId] = useState('');
  const [razorpayKeySecret, setRazorpayKeySecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // Product modal state
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<AdminProduct>(emptyProduct);
  const [savingProduct, setSavingProduct] = useState(false);
  const [uploadingProductImg, setUploadingProductImg] = useState(false);

  // Post modal state
  const [postModalOpen, setPostModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<AdminPost>(emptyPost);
  const [savingPost, setSavingPost] = useState(false);
  const [uploadingPostImg, setUploadingPostImg] = useState(false);

  useEffect(() => {
    const checkSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user && isAdminUser(session.user)) {
          setIsAdmin(true);
          setAdminEmail(session.user.email || '');
          loadAllAdminData();
        }
      } finally {
        setCheckingAuth(false);
      }
    };
    checkSession();
  }, []);

  const loadAllAdminData = async () => {
    setLoadingData(true);
    try {
      const [prods, blg, ords, usrs, settings] = await Promise.all([
        fetchAdminProducts(),
        fetchAdminPosts(),
        fetchAdminOrders(),
        fetchAdminUsers(),
        fetchAdminSettings(),
      ]);
      setProducts(prods);
      setPosts(blg);
      setOrders(ords);
      setUsers(usrs);
      setRazorpayKeyId(settings.razorpay_key_id);
      setRazorpayKeySecret(settings.razorpay_key_secret);
      const notesMap: Record<number, string> = {};
      ords.forEach((o) => {
        notesMap[o.id] = o.notes || '';
      });
      setOrderNotesDraft(notesMap);
      const prioMap: Record<number, string> = {};
      prods.forEach((p) => {
        if (p.id) prioMap[p.id] = String(p.sort_order ?? 999);
      });
      setPriorityDraft(prioMap);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load admin data');
    } finally {
      setLoadingData(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    try {
      const user = await adminSignIn(loginEmail, loginPassword);
      setIsAdmin(true);
      setAdminEmail(user.email || '');
      toast.success('Signed in as Super Admin');
      loadAllAdminData();
    } catch (err: any) {
      toast.error(err.message || 'Login failed');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await adminSignOut();
    setIsAdmin(false);
    setAdminEmail('');
    toast.info('Logged out from Admin');
  };

  // Product handlers
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct.name.trim()) {
      toast.error('Product name is required');
      return;
    }
    setSavingProduct(true);
    try {
      const toSave = {
        ...editingProduct,
        slug: editingProduct.slug.trim() || slugify(editingProduct.english_title || editingProduct.name),
      };
      await upsertProduct(toSave);
      toast.success(editingProduct.id ? 'Product updated!' : 'Product created!');
      setProductModalOpen(false);
      setProducts(await fetchAdminProducts());
    } catch (err: any) {
      toast.error(err.message || 'Failed to save product');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (id?: number) => {
    if (!id || !confirm('Delete this product?')) return;
    try {
      await deleteProduct(id);
      setProducts((prev) => prev.filter((p) => p.id !== id));
      toast.success('Product deleted');
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete product');
    }
  };

  const handleProductImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingProductImg(true);
    try {
      const url = await uploadMedia(file, 'products');
      setEditingProduct((prev) => ({ ...prev, image_url: url }));
      toast.success('Image uploaded!');
    } catch (err: any) {
      toast.error(err.message || 'Image upload failed');
    } finally {
      setUploadingProductImg(false);
    }
  };

  // Post handlers
  const handleSavePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPost.title.trim()) {
      toast.error('Post title is required');
      return;
    }
    setSavingPost(true);
    try {
      const toSave = {
        ...editingPost,
        slug: editingPost.slug.trim() || slugify(editingPost.title),
      };
      await upsertPost(toSave);
      toast.success(editingPost.id ? 'Blog post updated!' : 'Blog post published!');
      setPostModalOpen(false);
      setPosts(await fetchAdminPosts());
    } catch (err: any) {
      toast.error(err.message || 'Failed to save blog post');
    } finally {
      setSavingPost(false);
    }
  };

  const handleDeletePost = async (id?: number) => {
    if (!id || !confirm('Delete this blog post?')) return;
    try {
      await deletePost(id);
      setPosts((prev) => prev.filter((p) => p.id !== id));
      toast.success('Post deleted');
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete post');
    }
  };

  const handlePostImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPostImg(true);
    try {
      const url = await uploadMedia(file, 'posts');
      setEditingPost((prev) => ({ ...prev, featured_image_url: url }));
      toast.success('Image uploaded!');
    } catch (err: any) {
      toast.error(err.message || 'Image upload failed');
    } finally {
      setUploadingPostImg(false);
    }
  };

  // Order status & notes handler
  const handleOrderStatusChange = async (orderId: number, status: AdminOrder['status']) => {
    try {
      await updateOrderStatus(orderId, status);
      const targetOrder = orders.find((o) => o.id === orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status } : o)));
      toast.success(`Order #${orderId} marked as ${status}`);
      if (targetOrder?.customer_email) {
        sendOrderStatusEmail({
          orderId,
          customerName: `${targetOrder.billing?.first_name || ''} ${targetOrder.billing?.last_name || ''}`.trim() || 'Customer',
          customerEmail: targetOrder.customer_email,
          status,
          notes: targetOrder.notes || undefined,
          total: targetOrder.total,
        })
          .then(() => {
            toast.success(`Status update email sent to ${targetOrder.customer_email}`);
          })
          .catch((err) => {
            toast.warning(`Order updated, but email failed: ${err?.message || 'Edge Function not deployed yet'}`);
          });
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to update order');
    }
  };

  const handleSaveOrderNote = async (order: AdminOrder) => {
    const note = orderNotesDraft[order.id] ?? '';
    try {
      await updateOrderStatus(order.id, order.status, note);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, notes: note } : o)));
      toast.success(`Tracking/note saved for Order #${order.id}`);
      if (order.customer_email) {
        sendOrderStatusEmail({
          orderId: order.id,
          customerName: `${order.billing?.first_name || ''} ${order.billing?.last_name || ''}`.trim() || 'Customer',
          customerEmail: order.customer_email,
          status: order.status,
          notes: note,
          total: order.total,
        })
          .then(() => {
            toast.success(`Update email sent to ${order.customer_email}`);
          })
          .catch((err) => {
            toast.warning(`Note saved, but email failed: ${err?.message || 'Edge Function not deployed yet'}`);
          });
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to save note');
    }
  };

  // Derived analytics & filtered lists
  const totalRevenue = orders
    .filter((o) => o.is_paid || o.status === 'processing' || o.status === 'completed')
    .reduce((sum, o) => sum + Number(o.total || 0), 0);
  const pendingOrdersCount = orders.filter((o) => o.status === 'pending' || o.status === 'processing').length;
  const completedOrdersCount = orders.filter((o) => o.status === 'completed').length;

  const filteredOrders = orders.filter((o) => {
    const matchesStatus = orderStatusFilter === 'all' || o.status === orderStatusFilter;
    const q = orderSearch.trim().toLowerCase();
    if (!q) return matchesStatus;
    const fullName = `${o.billing?.first_name || ''} ${o.billing?.last_name || ''}`.toLowerCase();
    const email = (o.customer_email || '').toLowerCase();
    const phone = (o.billing?.phone || '').toLowerCase();
    return (
      matchesStatus &&
      (String(o.id).includes(q) || fullName.includes(q) || email.includes(q) || phone.includes(q))
    );
  });

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    const fullName = `${u.first_name || ''} ${u.last_name || ''}`.toLowerCase();
    const email = (u.email || '').toLowerCase();
    const phone = (u.billing?.phone || '').toLowerCase();
    return fullName.includes(q) || email.includes(q) || phone.includes(q);
  });

  const filteredProducts = products.filter((p) => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.name || '').toLowerCase().includes(q) ||
      (p.english_title || '').toLowerCase().includes(q) ||
      (p.category_name || '').toLowerCase().includes(q)
    );
  });

  const paginatedOrders = filteredOrders.slice((ordersPage - 1) * PAGE_SIZE, ordersPage * PAGE_SIZE);
  const paginatedUsers = filteredUsers.slice((usersPage - 1) * PAGE_SIZE, usersPage * PAGE_SIZE);
  const paginatedProducts = filteredProducts.slice((productsPage - 1) * PAGE_SIZE, productsPage * PAGE_SIZE);
  const paginatedPosts = posts.slice((postsPage - 1) * PAGE_SIZE, postsPage * PAGE_SIZE);

  const handleToggleProductStock = async (product: AdminProduct) => {
    const nextStock = product.stock_status === 'instock' ? 'outofstock' : 'instock';
    try {
      const updated = await upsertProduct({ ...product, stock_status: nextStock });
      setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      toast.success(`${product.name} marked ${nextStock === 'instock' ? 'In Stock' : 'Out of Stock'}`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to update stock');
    }
  };

  const handleSavePriority = async (product: AdminProduct) => {
    if (!product.id) return;
    const raw = priorityDraft[product.id] ?? String(product.sort_order ?? 999);
    const nextPriority = Math.max(1, parseInt(raw, 10) || 999);
    try {
      const updated = await upsertProduct({ ...product, sort_order: nextPriority });
      setProducts((prev) =>
        prev
          .map((p) => (p.id === updated.id ? updated : p))
          .sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999) || (a.id ?? 0) - (b.id ?? 0))
      );
      setPriorityDraft((prev) => ({ ...prev, [product.id!]: String(nextPriority) }));
      toast.success(`Priority set to #${nextPriority} for ${product.name}`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to update priority');
    }
  };

  const handleExportOrdersCSV = () => {
    const headers = ['Order ID', 'Date', 'Customer Name', 'Email', 'Phone', 'Address', 'Items', 'Total (INR)', 'Paid', 'Status', 'Payment ID'];
    const escapeCsv = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvRows = [headers.join(',')];
    filteredOrders.forEach((o) => {
      const name = `${o.billing?.first_name || ''} ${o.billing?.last_name || ''}`.trim();
      const addr = `${o.billing?.address_1 || ''}, ${o.billing?.city || ''}, ${o.billing?.state || ''} - ${o.billing?.postcode || ''}`;
      const itemsStr = (o.order_items || []).map((i) => `${i.quantity}x ${i.product_name}`).join('; ');
      csvRows.push([
        o.id,
        new Date(o.created_at).toISOString(),
        name,
        o.customer_email,
        o.billing?.phone || '',
        addr,
        itemsStr,
        o.total,
        o.is_paid ? 'Yes' : 'No',
        o.status,
        o.transaction_id || '',
      ].map(escapeCsv).join(','));
    });
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ramnaam-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Razorpay settings handler
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveAdminSettings(razorpayKeyId, razorpayKeySecret);
      toast.success('Razorpay credentials saved!');
    } catch (err: any) {
      toast.error(err.message || 'Failed to save credentials');
    } finally {
      setSavingSettings(false);
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-100 p-4">
        <Helmet>
          <title>Super Admin Login - Shri Ram Naam Vishwa Bank</title>
        </Helmet>
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center text-center">
            <img
              src={ramnamLogo}
              alt="Shri Ram Naam Vishwa Bank"
              className="h-20 w-20 object-contain mb-2"
            />
            <p className="text-sm font-semibold text-gray-700">श्री राम नाम विश्व बैंक समिति (रजि.)</p>
          </div>
          <Card className="w-full shadow-lg border-slate-200">
            <CardHeader className="text-center">
              <div className="mx-auto w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center mb-2">
                <ShieldCheck className="h-5 w-5 text-primary" />
              </div>
              <CardTitle className="text-2xl font-bold">Super Admin Login</CardTitle>
              <CardDescription>
                Sign in with your administrator account to manage products, blog posts, orders, and Razorpay settings.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="text-sm font-medium block mb-1">Admin Email</label>
                  <Input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="shop.raamnaambank@gmail.com"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium block mb-1">Password</label>
                  <Input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loggingIn}>
                  {loggingIn ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {loggingIn ? 'Signing in...' : 'Sign In to Admin'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const navItems = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'orders', label: 'Orders', icon: Package, count: orders.length },
    { id: 'users', label: 'Customers', icon: Users, count: users.length },
    { id: 'products', label: 'Products', icon: ShoppingBag, count: products.length },
    { id: 'posts', label: 'Blog / News', icon: FileText, count: posts.length },
    { id: 'settings', label: 'Razorpay', icon: CreditCard },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label || 'Dashboard';

  return (
    <div className="h-screen overflow-hidden flex bg-slate-100">
      <Helmet>
        <title>{activeNavLabel} - Super Admin | Ram Naam Bank</title>
      </Helmet>

      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* WordPress-style Dark Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#1d2327] text-slate-200 flex flex-col shrink-0 transition-transform duration-200 lg:static lg:h-screen lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-primary flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">Ram Naam Bank</p>
              <p className="text-[11px] text-slate-400 truncate">Super Admin</p>
            </div>
          </div>
          <button
            type="button"
            className="lg:hidden text-slate-400 hover:text-white"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 py-4 px-2.5 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full ${
                      isActive ? 'bg-white/20 text-white' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1.5">
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            <ExternalLink className="h-4 w-4" />
            <span>Visit Website</span>
          </a>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Right Content Column (independently scrollable) */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-y-auto">
        {/* Clean Admin Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              className="lg:hidden p-2 rounded-md border text-gray-600 hover:bg-gray-100"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-lg sm:text-xl font-bold text-gray-900 truncate">{activeNavLabel}</h1>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-gray-500">{adminEmail}</span>
            <Button size="sm" variant="outline" onClick={loadAllAdminData} disabled={loadingData} className="gap-1.5">
              <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
            {/* OVERVIEW / DASHBOARD TAB */}
            <TabsContent value="overview" className="space-y-6 mt-0">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <Card>
                  <CardContent className="p-4 flex items-center justify-between">
                    <div>
                      <p className="text-xs text-gray-500 uppercase">Paid Revenue</p>
                      <p className="text-2xl font-bold text-primary">₹{totalRevenue.toLocaleString()}</p>
                    </div>
                    <IndianRupee className="h-8 w-8 text-primary/20" />
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 flex items-center justify-between">
                    <div>
                      <p className="text-xs text-gray-500 uppercase">Total Orders</p>
                      <p className="text-2xl font-bold">{orders.length}</p>
                      <p className="text-xs text-gray-500">{pendingOrdersCount} active · {completedOrdersCount} completed</p>
                    </div>
                    <Package className="h-8 w-8 text-primary/20" />
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 flex items-center justify-between">
                    <div>
                      <p className="text-xs text-gray-500 uppercase">Customers</p>
                      <p className="text-2xl font-bold">{users.length}</p>
                    </div>
                    <Users className="h-8 w-8 text-primary/20" />
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 flex items-center justify-between">
                    <div>
                      <p className="text-xs text-gray-500 uppercase">Products</p>
                      <p className="text-2xl font-bold">{products.length}</p>
                    </div>
                    <ShoppingBag className="h-8 w-8 text-primary/20" />
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>Recent Orders</CardTitle>
                    <CardDescription>Latest 5 orders placed on your store.</CardDescription>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setActiveTab('orders')}>
                    View All Orders
                  </Button>
                </CardHeader>
                <CardContent className="space-y-3">
                  {orders.slice(0, 5).map((o) => (
                    <div key={o.id} className="flex items-center justify-between border rounded-lg p-3 bg-white">
                      <div>
                        <p className="font-semibold text-sm">
                          Order #{o.id} — {o.billing?.first_name} {o.billing?.last_name}
                        </p>
                        <p className="text-xs text-gray-500">
                          {o.customer_email} · {new Date(o.created_at).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={o.is_paid ? 'default' : 'secondary'} className="capitalize">
                          {o.status}
                        </Badge>
                        <span className="font-bold text-primary">₹{o.total}</span>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </TabsContent>

          {/* ORDERS TAB */}
          <TabsContent value="orders">
            <Card>
              <CardHeader>
                <div className="flex flex-col md:flex-row justify-between gap-4">
                  <div>
                    <CardTitle>Order Management</CardTitle>
                    <CardDescription>Search orders, update status, and add tracking notes visible to customers.</CardDescription>
                  </div>
                  <div className="flex gap-2 w-full md:w-auto">
                    <div className="relative flex-1 md:w-72">
                      <Search className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
                      <Input
                        className="pl-9"
                        placeholder="Search #id, name, email, phone..."
                        value={orderSearch}
                        onChange={(e) => {
                          setOrderSearch(e.target.value);
                          setOrdersPage(1);
                        }}
                      />
                    </div>
                    <Button variant="outline" onClick={handleExportOrdersCSV} className="shrink-0 gap-1.5">
                      <Download className="h-4 w-4" /> Export CSV
                    </Button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-3">
                  {['all', 'pending', 'processing', 'completed', 'cancelled', 'failed'].map((st) => (
                    <Button
                      key={st}
                      size="sm"
                      variant={orderStatusFilter === st ? 'default' : 'outline'}
                      onClick={() => {
                        setOrderStatusFilter(st);
                        setOrdersPage(1);
                      }}
                      className="capitalize"
                    >
                      {st}
                    </Button>
                  ))}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {paginatedOrders.length === 0 ? (
                  <p className="text-center text-gray-500 py-8">No matching orders found.</p>
                ) : (
                  paginatedOrders.map((order) => (
                    <div
                      key={order.id}
                      className="border rounded-lg p-4 bg-white flex flex-col md:flex-row justify-between gap-4"
                    >
                      <div className="space-y-1.5 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold">Order #{order.id}</span>
                          <Badge variant={order.is_paid ? 'default' : 'secondary'}>
                            {order.is_paid ? 'Paid' : 'Unpaid'}
                          </Badge>
                          <Badge variant="outline" className="capitalize">{order.status}</Badge>
                          <span className="text-xs text-gray-500">
                            {new Date(order.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-sm font-medium">
                          {order.billing?.first_name} {order.billing?.last_name} ({order.customer_email}) — {order.billing?.phone}
                        </p>
                        <p className="text-xs text-gray-500">
                          {order.billing?.address_1}, {order.billing?.city}, {order.billing?.state} - {order.billing?.postcode}
                        </p>
                        {order.transaction_id && (
                          <p className="text-xs text-green-700 font-mono">
                            Razorpay Payment ID: {order.transaction_id}
                          </p>
                        )}
                        <div className="pt-1 text-sm">
                          {order.order_items?.map((item) => (
                            <div key={item.id}>
                              • {item.quantity} × {item.product_name} (₹{item.total})
                            </div>
                          ))}
                        </div>
                        <div className="pt-2 flex gap-2 max-w-xl">
                          <Input
                            placeholder="Add tracking ID or customer note..."
                            value={orderNotesDraft[order.id] ?? ''}
                            onChange={(e) =>
                              setOrderNotesDraft((prev) => ({ ...prev, [order.id]: e.target.value }))
                            }
                            className="h-8 text-xs"
                          />
                          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => handleSaveOrderNote(order)}>
                            Save Note
                          </Button>
                        </div>
                      </div>
                      <div className="flex flex-col items-end justify-between gap-2 min-w-[160px]">
                        <span className="text-xl font-bold text-primary">₹{order.total}</span>
                        <select
                          value={order.status}
                          onChange={(e) =>
                            handleOrderStatusChange(order.id, e.target.value as AdminOrder['status'])
                          }
                          className="border rounded-md px-3 py-1.5 text-sm bg-white"
                        >
                          <option value="pending">pending</option>
                          <option value="processing">processing</option>
                          <option value="completed">completed</option>
                          <option value="cancelled">cancelled</option>
                          <option value="failed">failed</option>
                        </select>
                      </div>
                    </div>
                  ))
                )}
                <PaginationBar page={ordersPage} totalItems={filteredOrders.length} onPageChange={setOrdersPage} />
              </CardContent>
            </Card>
          </TabsContent>

          {/* USERS / CUSTOMERS TAB */}
          <TabsContent value="users">
            <Card>
              <CardHeader>
                <div className="flex flex-col md:flex-row justify-between gap-4">
                  <div>
                    <CardTitle>Registered Customers</CardTitle>
                    <CardDescription>All customers signed up via Email or Google Login, with their order history.</CardDescription>
                  </div>
                  <div className="relative w-full md:w-72">
                    <Search className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
                    <Input
                      className="pl-9"
                      placeholder="Search name, email, phone..."
                      value={userSearch}
                      onChange={(e) => {
                        setUserSearch(e.target.value);
                        setUsersPage(1);
                      }}
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {paginatedUsers.length === 0 ? (
                  <p className="text-center text-gray-500 py-8">No registered customers yet.</p>
                ) : (
                  paginatedUsers.map((u) => {
                    const userOrders = orders.filter(
                      (o) => o.customer_email?.toLowerCase() === u.email?.toLowerCase()
                    );
                    const totalSpent = userOrders
                      .filter((o) => o.is_paid || o.status === 'processing' || o.status === 'completed')
                      .reduce((s, o) => s + Number(o.total || 0), 0);

                    return (
                      <div key={u.id} className="border rounded-lg p-4 bg-white flex flex-col sm:flex-row justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold">
                              {u.first_name || u.last_name ? `${u.first_name} ${u.last_name}`.trim() : u.username || 'Customer'}
                            </span>
                            <Badge variant="outline">{userOrders.length} orders</Badge>
                            <span className="text-xs text-gray-500">
                              Joined {new Date(u.created_at).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-sm text-gray-600">{u.email}</p>
                          {u.billing?.phone && (
                            <p className="text-xs text-gray-500">
                              Phone: {u.billing.phone} · {u.billing.city}, {u.billing.state}
                            </p>
                          )}
                        </div>
                        <div className="flex sm:flex-col items-end justify-between gap-2">
                          <span className="font-bold text-primary">₹{totalSpent.toLocaleString()}</span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setOrderSearch(u.email);
                              setOrderStatusFilter('all');
                              setOrdersPage(1);
                              setActiveTab('orders');
                            }}
                          >
                            View Orders
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
                <PaginationBar page={usersPage} totalItems={filteredUsers.length} onPageChange={setUsersPage} />
              </CardContent>
            </Card>
          </TabsContent>

          {/* PRODUCTS TAB */}
          <TabsContent value="products">
            <Card>
              <CardHeader className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <CardTitle>Products</CardTitle>
                  <CardDescription>Add, edit, toggle stock, or remove store products.</CardDescription>
                </div>
                <div className="flex gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-64">
                    <Search className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
                    <Input
                      className="pl-9"
                      placeholder="Search products..."
                      value={productSearch}
                      onChange={(e) => {
                        setProductSearch(e.target.value);
                        setProductsPage(1);
                      }}
                    />
                  </div>
                  <Button
                    onClick={() => {
                      setEditingProduct({ ...emptyProduct });
                      setProductModalOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4 mr-2" /> Add Product
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {paginatedProducts.map((product) => (
                    <div key={product.id} className="border rounded-lg p-4 bg-white flex flex-col justify-between gap-3">
                      <div className="flex gap-3">
                        <img
                          src={product.image_url || '/placeholder.svg'}
                          alt={product.name}
                          className="w-16 h-16 object-cover rounded border shrink-0"
                        />
                        <div className="min-w-0">
                          <h3 className="font-semibold text-sm line-clamp-2">{product.name}</h3>
                          <p className="text-xs text-gray-500 line-clamp-1">{product.english_title}</p>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <span className="font-bold text-primary">₹{product.price}</span>
                            <Badge variant={product.status === 'publish' ? 'default' : 'secondary'}>
                              {product.status}
                            </Badge>
                            <button
                              type="button"
                              onClick={() => handleToggleProductStock(product)}
                              className={`text-xs px-2 py-0.5 rounded-full border cursor-pointer ${
                                product.stock_status === 'instock'
                                  ? 'border-green-600 text-green-700 bg-green-50'
                                  : 'border-red-500 text-red-600 bg-red-50'
                              }`}
                            >
                              {product.stock_status === 'instock' ? 'In Stock' : 'Out of Stock'}
                            </button>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-gray-500">Priority:</span>
                          <Input
                            type="number"
                            min={1}
                            className="h-7 w-16 text-xs px-2"
                            value={product.id ? (priorityDraft[product.id] ?? String(product.sort_order ?? 999)) : '999'}
                            onChange={(e) =>
                              product.id &&
                              setPriorityDraft((prev) => ({ ...prev, [product.id!]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSavePriority(product);
                              }
                            }}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => handleSavePriority(product)}
                          >
                            Set
                          </Button>
                        </div>
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingProduct({ ...product });
                              setProductModalOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-red-600"
                            onClick={() => handleDeleteProduct(product.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <PaginationBar page={productsPage} totalItems={filteredProducts.length} onPageChange={setProductsPage} />
              </CardContent>
            </Card>
          </TabsContent>

          {/* BLOG / NEWS TAB */}
          <TabsContent value="posts">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Blog / Latest Updates</CardTitle>
                  <CardDescription>Publish news and announcements to /news.</CardDescription>
                </div>
                <Button
                  onClick={() => {
                    setEditingPost({ ...emptyPost });
                    setPostModalOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4 mr-2" /> New Post
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {paginatedPosts.length === 0 ? (
                  <p className="text-center text-gray-500 py-8">No blog posts yet. Click "New Post" to publish one.</p>
                ) : (
                  paginatedPosts.map((post) => (
                    <div key={post.id} className="border rounded-lg p-4 bg-white flex flex-col sm:flex-row justify-between gap-4">
                      <div className="flex gap-3">
                        {post.featured_image_url && (
                          <img
                            src={post.featured_image_url}
                            alt={post.title}
                            className="w-16 h-16 object-cover rounded border shrink-0"
                          />
                        )}
                        <div>
                          <h3 className="font-semibold">{post.title}</h3>
                          <div className="flex gap-2 mt-1">
                            <Badge variant="outline">{post.language}</Badge>
                            <Badge variant={post.status === 'publish' ? 'default' : 'secondary'}>
                              {post.status}
                            </Badge>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingPost({ ...post });
                            setPostModalOpen(true);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-600"
                          onClick={() => handleDeletePost(post.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
                <PaginationBar page={postsPage} totalItems={posts.length} onPageChange={setPostsPage} />
              </CardContent>
            </Card>
          </TabsContent>

          {/* RAZORPAY SETTINGS TAB */}
          <TabsContent value="settings">
            <Card className="max-w-xl">
              <CardHeader>
                <CardTitle>Razorpay Payment Credentials</CardTitle>
                <CardDescription>
                  Update your Razorpay Key ID (used on Checkout) and Key Secret (stored securely for admin-only access).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveSettings} className="space-y-4">
                  <div>
                    <label className="text-sm font-medium block mb-1">Razorpay Key ID</label>
                    <Input
                      value={razorpayKeyId}
                      onChange={(e) => setRazorpayKeyId(e.target.value)}
                      placeholder="rzp_live_..."
                      required
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium block mb-1">Razorpay Key Secret</label>
                    <div className="flex gap-2">
                      <Input
                        type={showSecret ? 'text' : 'password'}
                        value={razorpayKeySecret}
                        onChange={(e) => setRazorpayKeySecret(e.target.value)}
                        placeholder="Enter Razorpay Key Secret"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setShowSecret((s) => !s)}
                      >
                        {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </Button>
                    </div>
                  </div>
                  <Button type="submit" disabled={savingSettings}>
                    {savingSettings ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Save Razorpay Credentials
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
      </div>

      {/* PRODUCT MODAL */}
      <Dialog open={productModalOpen} onOpenChange={setProductModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingProduct.id ? 'Edit Product' : 'Add New Product'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveProduct} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium block mb-1">Name (Hindi / Default) *</label>
                <Input
                  required
                  value={editingProduct.name}
                  onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-sm font-medium block mb-1">English Title</label>
                <Input
                  value={editingProduct.english_title}
                  onChange={(e) => setEditingProduct({ ...editingProduct, english_title: e.target.value })}
                />
              </div>
              <div>
                <label className="text-sm font-medium block mb-1">Slug (URL)</label>
                <Input
                  value={editingProduct.slug}
                  onChange={(e) => setEditingProduct({ ...editingProduct, slug: e.target.value })}
                  placeholder="auto-generated-from-title"
                />
              </div>
              <div>
                <label className="text-sm font-medium block mb-1">Category</label>
                <Input
                  value={editingProduct.category_name}
                  onChange={(e) => setEditingProduct({ ...editingProduct, category_name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-sm font-medium block mb-1">Price (₹) *</label>
                <Input
                  type="number"
                  required
                  value={editingProduct.price}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      price: Number(e.target.value),
                      regular_price: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div>
                <label className="text-sm font-medium block mb-1">Display Priority (1 = First on Shop)</label>
                <Input
                  type="number"
                  min={1}
                  value={editingProduct.sort_order ?? 999}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      sort_order: Math.max(1, Number(e.target.value) || 999),
                    })
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-sm font-medium block mb-1">Stock</label>
                  <select
                    value={editingProduct.stock_status}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        stock_status: e.target.value as 'instock' | 'outofstock',
                      })
                    }
                    className="w-full border rounded-md px-3 py-2 text-sm bg-white"
                  >
                    <option value="instock">In Stock</option>
                    <option value="outofstock">Out of Stock</option>
                  </select>
                </div>
                <div>
                  <label className="text-sm font-medium block mb-1">Status</label>
                  <select
                    value={editingProduct.status}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        status: e.target.value as 'publish' | 'draft',
                      })
                    }
                    className="w-full border rounded-md px-3 py-2 text-sm bg-white"
                  >
                    <option value="publish">Publish</option>
                    <option value="draft">Draft</option>
                  </select>
                </div>
              </div>
            </div>

            <div>
              <label className="text-sm font-medium block mb-1">Product Image</label>
              <div className="flex gap-2 items-center">
                <Input
                  value={editingProduct.image_url}
                  onChange={(e) => setEditingProduct({ ...editingProduct, image_url: e.target.value })}
                  placeholder="https://..."
                />
                <label className="cursor-pointer shrink-0">
                  <input type="file" accept="image/*" className="hidden" onChange={handleProductImageUpload} />
                  <Button type="button" variant="outline" asChild disabled={uploadingProductImg}>
                    <span>
                      {uploadingProductImg ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1" />
                      ) : (
                        <Upload className="h-4 w-4 mr-1" />
                      )}
                      Upload
                    </span>
                  </Button>
                </label>
              </div>
            </div>

            <div>
              <label className="text-sm font-medium block mb-1">Short Description</label>
              <Textarea
                rows={2}
                value={editingProduct.short_description}
                onChange={(e) => setEditingProduct({ ...editingProduct, short_description: e.target.value })}
              />
            </div>
            <div>
              <label className="text-sm font-medium block mb-1">Description (Hindi / HTML)</label>
              <Textarea
                rows={4}
                value={editingProduct.description}
                onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
              />
            </div>
            <div>
              <label className="text-sm font-medium block mb-1">English Description (HTML)</label>
              <Textarea
                rows={4}
                value={editingProduct.english_description}
                onChange={(e) => setEditingProduct({ ...editingProduct, english_description: e.target.value })}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setProductModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingProduct}>
                {savingProduct ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save Product
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* BLOG POST MODAL */}
      <Dialog open={postModalOpen} onOpenChange={setPostModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingPost.id ? 'Edit Blog Post' : 'New Blog Post'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSavePost} className="space-y-4">
            <div>
              <label className="text-sm font-medium block mb-1">Title *</label>
              <Input
                required
                value={editingPost.title}
                onChange={(e) => setEditingPost({ ...editingPost, title: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="text-sm font-medium block mb-1">Slug</label>
                <Input
                  value={editingPost.slug}
                  onChange={(e) => setEditingPost({ ...editingPost, slug: e.target.value })}
                  placeholder="auto-generated"
                />
              </div>
              <div>
                <label className="text-sm font-medium block mb-1">Language</label>
                <select
                  value={editingPost.language}
                  onChange={(e) =>
                    setEditingPost({ ...editingPost, language: e.target.value as 'hindi' | 'english' })
                  }
                  className="w-full border rounded-md px-3 py-2 text-sm bg-white"
                >
                  <option value="hindi">Hindi</option>
                  <option value="english">English</option>
                </select>
              </div>
              <div>
                <label className="text-sm font-medium block mb-1">Status</label>
                <select
                  value={editingPost.status}
                  onChange={(e) =>
                    setEditingPost({ ...editingPost, status: e.target.value as 'publish' | 'draft' })
                  }
                  className="w-full border rounded-md px-3 py-2 text-sm bg-white"
                >
                  <option value="publish">Publish</option>
                  <option value="draft">Draft</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-sm font-medium block mb-1">Featured Image</label>
              <div className="flex gap-2 items-center">
                <Input
                  value={editingPost.featured_image_url}
                  onChange={(e) => setEditingPost({ ...editingPost, featured_image_url: e.target.value })}
                  placeholder="https://..."
                />
                <label className="cursor-pointer shrink-0">
                  <input type="file" accept="image/*" className="hidden" onChange={handlePostImageUpload} />
                  <Button type="button" variant="outline" asChild disabled={uploadingPostImg}>
                    <span>
                      {uploadingPostImg ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1" />
                      ) : (
                        <Upload className="h-4 w-4 mr-1" />
                      )}
                      Upload
                    </span>
                  </Button>
                </label>
              </div>
            </div>

            <div>
              <label className="text-sm font-medium block mb-1">Short Excerpt</label>
              <Textarea
                rows={2}
                value={editingPost.excerpt}
                onChange={(e) => setEditingPost({ ...editingPost, excerpt: e.target.value })}
              />
            </div>

            <div>
              <label className="text-sm font-medium block mb-1">Content (HTML or Plain Text) *</label>
              <Textarea
                required
                rows={8}
                value={editingPost.content}
                onChange={(e) => setEditingPost({ ...editingPost, content: e.target.value })}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setPostModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingPost}>
                {savingPost ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save Post
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
