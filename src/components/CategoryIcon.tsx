import React from "react";
import {
  Banknote,
  Briefcase,
  Building2,
  Car,
  CreditCard,
  Film,
  Fuel,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  MoreHorizontal,
  Plane,
  PlusCircle,
  Receipt,
  Repeat,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Tag,
  Target,
  TrendingUp,
  User,
  Utensils,
  Wallet,
} from "lucide-react";

const ICON_MAP: Record<
  string,
  React.ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  Utensils,
  ShoppingBasket,
  ShoppingBag,
  Car,
  Fuel,
  GraduationCap,
  HeartPulse,
  Film,
  Home,
  Receipt,
  Repeat,
  Plane,
  Landmark,
  User,
  Briefcase,
  MoreHorizontal,
  Wallet,
  Laptop,
  Gift,
  TrendingUp,
  PlusCircle,
  Building2,
  Banknote,
  Smartphone,
  CreditCard,
  ShieldCheck,
  Target,
  Tag,
};

export function CategoryIcon({
  name,
  className = "h-5 w-5",
  strokeWidth = 1.5,
}: {
  name?: string | null;
  className?: string;
  strokeWidth?: number;
}) {
  const Icon = (name && ICON_MAP[name]) || Tag;
  return <Icon className={className} strokeWidth={strokeWidth} />;
}
