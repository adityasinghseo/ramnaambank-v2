import { supabase } from '@/lib/supabase';
import { Product, Category } from '../types';

interface SupabaseProductRow {
  id: number;
  name: string;
  slug: string;
  english_title: string | null;
  description: string | null;
  english_description: string | null;
  short_description: string | null;
  price: number | string;
  regular_price: number | string | null;
  sale_price: number | string | null;
  image_url: string | null;
  gallery_urls: string[] | null;
  category_name: string | null;
  category_slug: string | null;
  stock_status: string;
}

const mapProduct = (row: SupabaseProductRow): Product => {
  const images: { id: number; src: string; alt: string }[] = [];
  if (row.image_url) {
    images.push({ id: 1, src: row.image_url, alt: row.name });
  }
  if (Array.isArray(row.gallery_urls)) {
    row.gallery_urls.forEach((url, index) => {
      if (url && url !== row.image_url) {
        images.push({ id: index + 2, src: url, alt: row.name });
      }
    });
  }

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    permalink: `/product/${row.slug}`,
    price: String(row.price ?? 0),
    regular_price: row.regular_price != null ? String(row.regular_price) : String(row.price ?? 0),
    sale_price: row.sale_price != null ? String(row.sale_price) : '',
    images,
    description: row.description || '',
    short_description: row.short_description || '',
    categories: row.category_name
      ? [
          {
            id: 1,
            name: row.category_name,
            slug: row.category_slug || row.category_name.toLowerCase().replace(/\s+/g, '-'),
          },
        ]
      : [],
    stock_status: row.stock_status || 'instock',
    acf: {
      english_title: row.english_title || undefined,
      english_description: row.english_description || undefined,
    },
  };
};

export const fetchProducts = async (
  page = 1,
  perPage = 12
): Promise<{ products: Product[]; totalPages: number }> => {
  const from = (page - 1) * perPage;
  const to = from + perPage - 1;

  const { data, error, count } = await supabase
    .from('products')
    .select('*', { count: 'exact' })
    .eq('status', 'publish')
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true })
    .range(from, to);

  if (error) {
    console.error('Error fetching products from Supabase:', error);
    throw error;
  }

  const totalCount = count ?? (data?.length || 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / perPage));

  return {
    products: (data || []).map((row) => mapProduct(row as SupabaseProductRow)),
    totalPages,
  };
};

export const fetchProductBySlug = async (slug: string): Promise<Product | null> => {
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .eq('slug', slug)
    .eq('status', 'publish')
    .maybeSingle();

  if (error) {
    console.error('Error fetching product by slug from Supabase:', error);
    throw error;
  }

  return data ? mapProduct(data as SupabaseProductRow) : null;
};

export const fetchCategories = async (): Promise<Category[]> => {
  const { data, error } = await supabase
    .from('products')
    .select('category_name, category_slug, image_url')
    .eq('status', 'publish');

  if (error) {
    console.error('Error fetching categories from Supabase:', error);
    throw error;
  }

  const map = new Map<string, Category>();
  let idx = 1;

  (data || []).forEach((row: { category_name: string | null; category_slug: string | null; image_url: string | null }) => {
    const name = row.category_name || 'Uncategorized';
    const slug = row.category_slug || name.toLowerCase().replace(/\s+/g, '-');
    const existing = map.get(slug);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(slug, {
        id: idx++,
        name,
        slug,
        count: 1,
        image: row.image_url ? { src: row.image_url } : null,
      });
    }
  });

  return Array.from(map.values());
};
