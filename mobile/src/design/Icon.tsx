// The one icon set (lucide, stroke 1.8, 24px). Screens use <Icon name="..." />
// so the set can be swapped in one place. Never use emoji as icons.
import React from 'react';
import {
  ArrowLeft, ArrowRight, Banknote, Bell, Camera, Check, ChevronDown, ChevronLeft,
  ChevronRight, CircleAlert, CircleCheck, Clock, Copy, CreditCard, Ellipsis, Eye,
  EyeOff, Flag, Globe, Heart, House, Image, Inbox, Info, Lock, LockOpen, LogOut,
  Mail, MapPin, MessageCircle, Minus, Package, Paperclip, Pencil, Phone, Plus,
  RefreshCw, Search, Send, Settings, Share2, ShieldCheck, SlidersHorizontal, Star,
  Store, Tag, Trash2, Truck, Upload, User, Wallet, X,
  type LucideIcon,
} from 'lucide-react-native';
import { useTheme } from './useTheme';

const ICONS = {
  'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight,
  banknote: Banknote,
  bell: Bell,
  camera: Camera,
  check: Check,
  'check-circle': CircleCheck,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  alert: CircleAlert,
  clock: Clock,
  copy: Copy,
  card: CreditCard,
  more: Ellipsis,
  eye: Eye,
  'eye-off': EyeOff,
  flag: Flag,
  globe: Globe,
  heart: Heart,
  home: House,
  image: Image,
  inbox: Inbox,
  info: Info,
  lock: Lock,
  unlock: LockOpen,
  logout: LogOut,
  mail: Mail,
  pin: MapPin,
  chat: MessageCircle,
  minus: Minus,
  package: Package,
  attach: Paperclip,
  edit: Pencil,
  phone: Phone,
  plus: Plus,
  refresh: RefreshCw,
  search: Search,
  send: Send,
  settings: Settings,
  share: Share2,
  shield: ShieldCheck,
  filter: SlidersHorizontal,
  star: Star,
  store: Store,
  tag: Tag,
  trash: Trash2,
  truck: Truck,
  upload: Upload,
  user: User,
  wallet: Wallet,
  close: X,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

interface IconProps {
  name: IconName;
  size?: number;
  /** Defaults to the theme's ink colour. */
  color?: string;
  strokeWidth?: number;
  /** Decorative icons are hidden from screen readers; pass a label otherwise. */
  accessibilityLabel?: string;
}

export function Icon({ name, size = 24, color, strokeWidth = 1.8, accessibilityLabel }: IconProps) {
  const { colors } = useTheme();
  const Glyph = ICONS[name];
  return (
    <Glyph
      size={size}
      color={color ?? colors.ink}
      strokeWidth={strokeWidth}
      accessible={!!accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? 'yes' : 'no-hide-descendants'}
    />
  );
}
