import { supabase } from '@/lib/supabase';
import { LoginCredentials, SignupData, User } from '../types';

const mapProfileToUser = (profile: any, fallbackEmail = ''): User => ({
  id: profile.id,
  email: profile.email || fallbackEmail,
  first_name: profile.first_name || '',
  last_name: profile.last_name || '',
  username: profile.username || '',
  billing: profile.billing && Object.keys(profile.billing).length > 0 ? profile.billing : undefined,
  shipping: profile.shipping && Object.keys(profile.shipping).length > 0 ? profile.shipping : undefined,
  saved_cart: Array.isArray(profile.saved_cart) ? profile.saved_cart : [],
});

export const getUserProfile = async (userId: string, fallbackEmail = ''): Promise<User | null> => {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    console.error('Error fetching profile:', error);
    return null;
  }

  if (!data) {
    return {
      id: userId,
      email: fallbackEmail,
      first_name: '',
      last_name: '',
      username: fallbackEmail.split('@')[0] || '',
    };
  }

  return mapProfileToUser(data, fallbackEmail);
};

export const login = async (credentials: LoginCredentials): Promise<{ token: string; user: User }> => {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: credentials.username.trim(),
    password: credentials.password,
  });

  if (error || !data.user) {
    throw error || new Error('Login failed');
  }

  const profile = await getUserProfile(data.user.id, data.user.email || '');

  return {
    token: data.session?.access_token || '',
    user: profile || {
      id: data.user.id,
      email: data.user.email || '',
      first_name: '',
      last_name: '',
      username: data.user.email?.split('@')[0] || '',
    },
  };
};

export const loginWithGoogle = async (redirectPath = '/profile') => {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}${redirectPath}`,
    },
  });
  if (error) {
    throw error;
  }
};

export const syncMyOrders = async () => {
  try {
    await supabase.rpc('sync_my_orders');
  } catch (err) {
    console.warn('Order sync skipped:', err);
  }
};

export const signup = async (data: SignupData): Promise<{ user: User; hasSession: boolean }> => {
  const { data: authData, error } = await supabase.auth.signUp({
    email: data.email.trim(),
    password: data.password || '',
    options: {
      data: {
        first_name: data.first_name,
        last_name: data.last_name,
        username: data.username || data.email.split('@')[0],
      },
    },
  });

  if (error || !authData.user) {
    throw error || new Error('Signup failed');
  }

  // Prevent duplicate user confusion if email already exists (e.g. via Google Login)
  if (Array.isArray(authData.user.identities) && authData.user.identities.length === 0) {
    throw new Error('An account with this email already exists. Please sign in or use Continue with Google.');
  }

  const profile = await getUserProfile(authData.user.id, authData.user.email || data.email);
  const user: User = profile || {
    id: authData.user.id,
    email: authData.user.email || data.email,
    first_name: data.first_name,
    last_name: data.last_name,
    username: data.username || data.email.split('@')[0],
  };

  return { user, hasSession: Boolean(authData.session) };
};

export const logout = async () => {
  await supabase.auth.signOut();
};

export const resetPassword = async (email: string) => {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/login`,
  });
  if (error) {
    throw error;
  }
};

export const updateCustomer = async (id: string, data: Partial<User>): Promise<User> => {
  const payload: Record<string, any> = {
    updated_at: new Date().toISOString(),
  };

  if (data.first_name !== undefined) payload.first_name = data.first_name;
  if (data.last_name !== undefined) payload.last_name = data.last_name;
  if (data.billing !== undefined) payload.billing = data.billing;
  if (data.shipping !== undefined) payload.shipping = data.shipping;
  if (data.saved_cart !== undefined) payload.saved_cart = data.saved_cart;

  const { data: updated, error } = await supabase
    .from('profiles')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    console.error('Error updating profile:', error);
    throw error;
  }

  return mapProfileToUser(updated);
};
