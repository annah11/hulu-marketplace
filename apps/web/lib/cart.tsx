"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "./api";
import { useAuth } from "./auth";
import type { Cart, CartLine, ProductCard, PublicSettings } from "./types";

/**
 * One cart API for the whole app. Signed-in users use the server cart (`/cart`). Guests keep a
 * cart in localStorage that is merged into the server cart (with stock checks) when they sign in.
 * Prices shown to guests are display-only; checkout always re-prices on the server.
 */

const GUEST_KEY = "mnalesh_guest_cart";
interface GuestLine {
  productId: string;
  quantity: number;
  product: ProductCard;
}

function readGuest(): GuestLine[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? "[]") as GuestLine[];
    return Array.isArray(parsed) ? parsed.filter((l) => l && typeof l.productId === "string" && l.quantity > 0) : [];
  } catch {
    return [];
  }
}

function writeGuest(lines: GuestLine[]) {
  window.localStorage.setItem(GUEST_KEY, JSON.stringify(lines));
}

export function usePublicSettings() {
  return useQuery({
    queryKey: ["settings", "public"],
    queryFn: () => api<PublicSettings>("/settings/public", { auth: false }),
    staleTime: 5 * 60_000,
  });
}

function guestCart(lines: GuestLine[], settings?: PublicSettings): Cart {
  const items: CartLine[] = lines.map((l) => ({
    id: l.productId,
    quantity: l.quantity,
    product: l.product,
    available: l.product.stock > 0,
    exceedsStock: l.quantity > l.product.stock,
    lineTotalCents: l.product.priceCents * l.quantity,
  }));
  const subtotalCents = items.filter((i) => i.available).reduce((s, i) => s + i.lineTotalCents, 0);
  const threshold = settings?.freeDeliveryThresholdCents ?? 0;
  const deliveryFeeCents = subtotalCents === 0 || (threshold > 0 && subtotalCents >= threshold) ? 0 : (settings?.deliveryFeeCents ?? 0);
  return {
    items,
    itemCount: items.reduce((n, i) => n + i.quantity, 0),
    subtotalCents,
    deliveryFeeCents,
    totalCents: subtotalCents + deliveryFeeCents,
    freeDeliveryThresholdCents: threshold,
    currency: "ETB",
  };
}

interface CartValue {
  cart: Cart | undefined;
  loading: boolean;
  isGuest: boolean;
  add: (product: ProductCard, quantity?: number) => Promise<boolean>;
  setQuantity: (lineId: string, quantity: number) => Promise<void>;
  remove: (lineId: string) => Promise<void>;
  clear: () => Promise<void>;
  pending: boolean;
}

const CartContext = createContext<CartValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const settings = usePublicSettings();
  const [guestLines, setGuestLines] = useState<GuestLine[]>([]);
  const merging = useRef(false);

  useEffect(() => setGuestLines(readGuest()), []);

  const serverCart = useQuery({
    queryKey: ["cart"],
    queryFn: () => api<Cart>("/cart"),
    enabled: !!user,
  });

  // Merge the guest cart into the account cart once after sign-in.
  useEffect(() => {
    if (!user || merging.current) return;
    const lines = readGuest();
    if (lines.length === 0) return;
    merging.current = true;
    api<Cart>("/cart/merge", { body: { items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity })) } })
      .then((cart) => {
        queryClient.setQueryData(["cart"], cart);
        writeGuest([]);
        setGuestLines([]);
      })
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => {
        merging.current = false;
      });
  }, [user, queryClient]);

  const setServerCart = (cart: Cart) => queryClient.setQueryData(["cart"], cart);
  const mutation = useMutation({
    mutationFn: (fn: () => Promise<Cart>) => fn(),
    onSuccess: setServerCart,
  });

  const updateGuest = useCallback((fn: (lines: GuestLine[]) => GuestLine[]) => {
    const next = fn(readGuest());
    writeGuest(next);
    setGuestLines(next);
  }, []);

  const add = useCallback(
    async (product: ProductCard, quantity = 1) => {
      try {
        if (user) {
          await mutation.mutateAsync(() => api<Cart>("/cart/items", { body: { productId: product.id, quantity } }));
        } else {
          const existing = readGuest().find((l) => l.productId === product.id);
          if ((existing?.quantity ?? 0) + quantity > product.stock) {
            toast.error(product.stock === 0 ? "This product is out of stock" : `Only ${product.stock} left in stock`);
            return false;
          }
          updateGuest((lines) =>
            existing
              ? lines.map((l) => (l.productId === product.id ? { ...l, quantity: l.quantity + quantity, product } : l))
              : [...lines, { productId: product.id, quantity, product }],
          );
        }
        return true;
      } catch (err) {
        toast.error(errorMessage(err));
        return false;
      }
    },
    [user, mutation, updateGuest],
  );

  const setQuantity = useCallback(
    async (lineId: string, quantity: number) => {
      try {
        if (user) await mutation.mutateAsync(() => api<Cart>(`/cart/items/${lineId}`, { method: "PATCH", body: { quantity } }));
        else updateGuest((lines) => lines.map((l) => (l.productId === lineId ? { ...l, quantity } : l)));
      } catch (err) {
        toast.error(errorMessage(err));
      }
    },
    [user, mutation, updateGuest],
  );

  const remove = useCallback(
    async (lineId: string) => {
      try {
        if (user) await mutation.mutateAsync(() => api<Cart>(`/cart/items/${lineId}`, { method: "DELETE" }));
        else updateGuest((lines) => lines.filter((l) => l.productId !== lineId));
      } catch (err) {
        toast.error(errorMessage(err));
      }
    },
    [user, mutation, updateGuest],
  );

  const clear = useCallback(async () => {
    try {
      if (user) await mutation.mutateAsync(() => api<Cart>("/cart", { method: "DELETE" }));
      else updateGuest(() => []);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }, [user, mutation, updateGuest]);

  const cart = user ? serverCart.data : guestCart(guestLines, settings.data);
  const value: CartValue = {
    cart,
    loading: authLoading || (!!user && serverCart.isLoading),
    isGuest: !user,
    add,
    setQuantity,
    remove,
    clear,
    pending: mutation.isPending,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
