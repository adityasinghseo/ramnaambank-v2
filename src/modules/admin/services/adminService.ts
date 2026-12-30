import { supabase } from '@/lib/supabase';

export interface AdminProduct {
  id?: number;
  name: string;
  slug: string;
  english_title: string;
  description: string;
  english_description: string;
  short_description: string;
  price: number;
  regular_price: number;
  sale_price: number | null;
  image_url: string;
  gallery_urls: string[];
  category_name: string;
  category_slug: string;
  stock_status: 'instock' | 'outofstock';
  status: 'publish' | 'draft';
  sort_order?: number;
  created_at?: string;
}

export interface AdminPost {
  id?: number;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  featured_image_url: string;
  author_name: string;
  language: 'hindi' | 'english';
  status: 'publish' | 'draft';
  published_at?: string;
}

export interface AdminOrder {
  id: number;
  customer_email: string;
  status: 'pending' | 'processing' | 'completed' | 'cancelled' | 'failed';
  currency: string;
  total: number;
  payment_method: string;
  transaction_id: string | null;
  is_paid: boolean;
  billing: Record<string, any>;
  notes: string | null;
  created_at: string;
  order_items: Array<{
    id: number;
    product_id: number | null;
    product_name: string;
    quantity: number;
    unit_price: number;
    total: number;
  }>;
}

export const isAdminUser = (user: any): boolean => {
  return user?.app_metadata?.role === 'admin';
};

export const adminSignIn = async (email: string, password: string) => {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error || !data.user) {
    throw error || new Error('Login failed');
  }
  if (!isAdminUser(data.user)) {
    await supabase.auth.signOut();
    throw new Error('Access denied: this account does not have Super Admin privileges.');
  }
  return data.user;
};

export const adminSignOut = async () => {
  await supabase.auth.signOut();
};

export const uploadMedia = async (file: File, folder: 'products' | 'posts'): Promise<string> => {
  const ext = file.name.split('.').pop() || 'jpg';
  const safeName = file.name
    .replace(/\.[^/.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'image';
  const path = `${folder}/${Date.now()}-${safeName}.${ext}`;

  const { error } = await supabase.storage.from('media').upload(path, file, {
    upsert: true,
    contentType: file.type || 'image/jpeg',
  });
  if (error) throw error;

  const { data } = supabase.storage.from('media').getPublicUrl(path);
  return data.publicUrl;
};

// PRODUCTS
export const fetchAdminProducts = async (): Promise<AdminProduct[]> => {
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true });
  if (error) throw error;
  return (data || []) as AdminProduct[];
};

export const upsertProduct = async (product: AdminProduct): Promise<AdminProduct> => {
  const payload = {
    name: product.name,
    slug: product.slug,
    english_title: product.english_title || null,
    description: product.description || '',
    english_description: product.english_description || '',
    short_description: product.short_description || '',
    price: Number(product.price) || 0,
    regular_price: Number(product.regular_price || product.price) || 0,
    sale_price: product.sale_price ? Number(product.sale_price) : null,
    image_url: product.image_url || null,
    gallery_urls: product.gallery_urls || [],
    category_name: product.category_name || 'Uncategorized',
    category_slug: (product.category_name || 'Uncategorized')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'uncategorized',
    stock_status: product.stock_status,
    status: product.status,
    sort_order: product.sort_order !== undefined && product.sort_order !== null ? Number(product.sort_order) : 999,
  };

  if (product.id) {
    const { data, error } = await supabase
      .from('products')
      .update(payload)
      .eq('id', product.id)
      .select('*')
      .single();
    if (error) throw error;
    return data as AdminProduct;
  } else {
    const { data, error } = await supabase
      .from('products')
      .insert(payload)
      .select('*')
      .single();
    if (error) throw error;
    return data as AdminProduct;
  }
};

export const deleteProduct = async (id: number) => {
  const { error } = await supabase.from('products').delete().eq('id', id);
  if (error) throw error;
};

// BLOG POSTS
export const fetchAdminPosts = async (): Promise<AdminPost[]> => {
  const { data, error } = await supabase
    .from('posts')
    .select('*')
    .order('published_at', { ascending: false });
  if (error) throw error;
  return (data || []) as AdminPost[];
};

export const upsertPost = async (post: AdminPost): Promise<AdminPost> => {
  const payload = {
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt || '',
    content: post.content || '',
    featured_image_url: post.featured_image_url || null,
    author_name: post.author_name || 'Shri Ram Naam Vishwa Bank',
    language: post.language,
    status: post.status,
    published_at: post.published_at || new Date().toISOString(),
  };

  if (post.id) {
    const { data, error } = await supabase
      .from('posts')
      .update(payload)
      .eq('id', post.id)
      .select('*')
      .single();
    if (error) throw error;
    return data as AdminPost;
  } else {
    const { data, error } = await supabase
      .from('posts')
      .insert(payload)
      .select('*')
      .single();
    if (error) throw error;
    return data as AdminPost;
  }
};

export const deletePost = async (id: number) => {
  const { error } = await supabase.from('posts').delete().eq('id', id);
  if (error) throw error;
};

export interface AdminUserProfile {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  username: string;
  billing: Record<string, any>;
  created_at: string;
}

// ORDERS
export const fetchAdminOrders = async (): Promise<AdminOrder[]> => {
  const { data, error } = await supabase
    .from('orders')
    .select(`
      *,
      order_items (
        id,
        product_id,
        product_name,
        quantity,
        unit_price,
        total
      )
    `)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data || []) as AdminOrder[];
};

export const updateOrderStatus = async (
  orderId: number,
  status: AdminOrder['status'],
  notes?: string
) => {
  const updateData: Record<string, any> = { status };
  if (notes !== undefined) updateData.notes = notes;
  const { error } = await supabase.from('orders').update(updateData).eq('id', orderId);
  if (error) throw error;
};

// USERS / CUSTOMERS
export const fetchAdminUsers = async (): Promise<AdminUserProfile[]> => {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, first_name, last_name, username, billing, created_at')
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data || []) as AdminUserProfile[];
};

// RAZORPAY & STORE SETTINGS
export const getPublicRazorpayKeyId = async (): Promise<string> => {
  try {
    const { data } = await supabase
      .from('store_settings')
      .select('razorpay_key_id')
      .eq('id', 1)
      .maybeSingle();
    return data?.razorpay_key_id || import.meta.env.VITE_RAZORPAY_KEY_ID || '';
  } catch {
    return import.meta.env.VITE_RAZORPAY_KEY_ID || '';
  }
};

export const fetchAdminSettings = async (): Promise<{
  razorpay_key_id: string;
  razorpay_key_secret: string;
}> => {
  const [settingsRes, secretsRes] = await Promise.all([
    supabase.from('store_settings').select('razorpay_key_id').eq('id', 1).maybeSingle(),
    supabase.from('admin_secrets').select('razorpay_key_secret').eq('id', 1).maybeSingle(),
  ]);
  if (settingsRes.error) throw settingsRes.error;
  if (secretsRes.error) throw secretsRes.error;
  return {
    razorpay_key_id: settingsRes.data?.razorpay_key_id || '',
    razorpay_key_secret: secretsRes.data?.razorpay_key_secret || '',
  };
};

export const saveAdminSettings = async (
  razorpay_key_id: string,
  razorpay_key_secret: string
) => {
  const now = new Date().toISOString();
  const [s1, s2] = await Promise.all([
    supabase
      .from('store_settings')
      .upsert({ id: 1, razorpay_key_id: razorpay_key_id.trim(), updated_at: now }),
    supabase
      .from('admin_secrets')
      .upsert({ id: 1, razorpay_key_secret: razorpay_key_secret.trim(), updated_at: now }),
  ]);
  if (s1.error) throw s1.error;
  if (s2.error) throw s2.error;
};
