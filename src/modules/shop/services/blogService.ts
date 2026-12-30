import { supabase } from '@/lib/supabase';

export interface BlogPost {
  id: number;
  date: string;
  slug: string;
  link: string;
  title: {
    rendered: string;
  };
  content: {
    rendered: string;
    protected: boolean;
  };
  excerpt: {
    rendered: string;
    protected: boolean;
  };
  _embedded?: {
    'wp:featuredmedia'?: Array<{
      source_url: string;
      alt_text?: string;
    }>;
    author?: Array<{
      name: string;
      link: string;
    }>;
  };
}

interface SupabasePostRow {
  id: number;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string;
  featured_image_url: string | null;
  author_name: string | null;
  language: 'hindi' | 'english';
  published_at: string;
}

const mapPost = (row: SupabasePostRow): BlogPost => ({
  id: row.id,
  date: row.published_at,
  slug: row.slug,
  link: `/news/${row.slug}`,
  title: {
    rendered: row.title,
  },
  content: {
    rendered: row.content || '',
    protected: false,
  },
  excerpt: {
    rendered: row.excerpt || '',
    protected: false,
  },
  _embedded: {
    'wp:featuredmedia': row.featured_image_url
      ? [{ source_url: row.featured_image_url, alt_text: row.title }]
      : undefined,
    author: row.author_name
      ? [{ name: row.author_name, link: '' }]
      : undefined,
  },
});

export const fetchPosts = async (
  page = 1,
  perPage = 10,
  lang?: string
): Promise<BlogPost[]> => {
  const from = (page - 1) * perPage;
  const to = from + perPage - 1;

  let query = supabase
    .from('posts')
    .select('*')
    .eq('status', 'publish')
    .order('published_at', { ascending: false })
    .range(from, to);

  if (lang === 'english' || lang === 'hindi') {
    query = query.eq('language', lang);
  }

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching blog posts from Supabase:', error);
    throw error;
  }

  return (data || []).map((row) => mapPost(row as SupabasePostRow));
};

export const fetchPostBySlug = async (slug: string): Promise<BlogPost | null> => {
  const { data, error } = await supabase
    .from('posts')
    .select('*')
    .eq('slug', slug)
    .eq('status', 'publish')
    .maybeSingle();

  if (error) {
    console.error('Error fetching post by slug from Supabase:', error);
    throw error;
  }

  return data ? mapPost(data as SupabasePostRow) : null;
};
