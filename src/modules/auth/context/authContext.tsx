import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { User, LoginCredentials, SignupData } from '../types';
import * as authService from '../services/authService';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { useCartStore } from '@/modules/shop/context/cartStore';

interface AuthContextType {
    user: User | null;
    isLoading: boolean;
    isAuthenticated: boolean;
    login: (credentials: LoginCredentials) => Promise<void>;
    loginWithGoogle: (redirectPath?: string) => Promise<void>;
    signup: (data: SignupData) => Promise<void>;
    logout: () => void;
    updateProfile: (data: Partial<User>) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);

    useEffect(() => {
        let mounted = true;

        const initSession = async () => {
            try {
                const { data: { session } } = await supabase.auth.getSession();
                if (session?.user && mounted) {
                    await authService.syncMyOrders();
                    const profile = await authService.getUserProfile(
                        session.user.id,
                        session.user.email || ''
                    );
                    if (mounted) setUser(profile);
                }
            } catch (err) {
                console.error('Failed to restore Supabase session:', err);
            } finally {
                if (mounted) setIsLoading(false);
            }
        };

        initSession();

        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
            if (!mounted) return;
            if (event === 'SIGNED_OUT' || !session?.user) {
                setUser(null);
            } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
                if (event === 'SIGNED_IN') {
                    await authService.syncMyOrders();
                }
                const profile = await authService.getUserProfile(
                    session.user.id,
                    session.user.email || ''
                );
                if (mounted) setUser(profile);
            }
        });

        return () => {
            mounted = false;
            subscription.unsubscribe();
        };
    }, []);

    const login = async (credentials: LoginCredentials) => {
        setIsLoading(true);
        try {
            const { user: loggedInUser } = await authService.login(credentials);
            await authService.syncMyOrders();
            setUser(loggedInUser);
            toast.success("Welcome back!");

            if (Array.isArray(loggedInUser.saved_cart) && loggedInUser.saved_cart.length > 0) {
                const { restoreCart } = useCartStore.getState();
                restoreCart(loggedInUser.saved_cart);
            }
        } catch (error: any) {
            console.error(error);
            const msg = error.message || "Login failed. Please check your credentials.";
            toast.error(msg);
            throw error;
        } finally {
            setIsLoading(false);
        }
    };

    const loginWithGoogle = async (redirectPath = '/profile') => {
        try {
            await authService.loginWithGoogle(redirectPath);
        } catch (error: any) {
            toast.error(error.message || "Google sign-in failed.");
            throw error;
        }
    };

    const signup = async (data: SignupData) => {
        setIsLoading(true);
        try {
            const { user: newUser, hasSession } = await authService.signup(data);
            if (hasSession) {
                await authService.syncMyOrders();
                setUser(newUser);
                toast.success("Account created successfully!");
            } else {
                toast.success("Account created! Please check your email to verify, or sign in with Google.");
            }
        } catch (error: any) {
            console.error(error);
            const msg = error.message || "Signup failed.";
            toast.error(msg);
            throw error;
        } finally {
            setIsLoading(false);
        }
    };

    const logout = () => {
        authService.logout().catch((err) => console.error('Logout error:', err));
        setUser(null);
        toast.info("Logged out successfully");
    };

    const updateProfile = async (data: Partial<User>) => {
        if (!user) return;
        setIsLoading(true);
        try {
            const updatedUser = await authService.updateCustomer(user.id, data);
            setUser(updatedUser);
            toast.success("Profile updated!");
        } catch (error) {
            toast.error("Failed to update profile.");
            throw error;
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AuthContext.Provider value={{ user, isLoading, isAuthenticated: !!user, login, loginWithGoogle, signup, logout, updateProfile }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
