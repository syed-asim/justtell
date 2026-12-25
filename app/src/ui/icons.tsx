import { I18nManager, Platform } from 'react-native';
import AlarmClock from 'lucide-react-native/icons/alarm-clock';
import ArrowDown from 'lucide-react-native/icons/arrow-down';
import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import ArrowRight from 'lucide-react-native/icons/arrow-right';
import ArrowUp from 'lucide-react-native/icons/arrow-up';
import Bell from 'lucide-react-native/icons/bell';
import CalendarIcon from 'lucide-react-native/icons/calendar';
import Camera from 'lucide-react-native/icons/camera';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import ClipboardPaste from 'lucide-react-native/icons/clipboard-paste';
import Clock from 'lucide-react-native/icons/clock';
import CloudOff from 'lucide-react-native/icons/cloud-off';
import Columns3 from 'lucide-react-native/icons/columns-3';
import Copy from 'lucide-react-native/icons/copy';
import Flag from 'lucide-react-native/icons/flag';
import Globe from 'lucide-react-native/icons/globe';
import History from 'lucide-react-native/icons/history';
import House from 'lucide-react-native/icons/house';
import ImageIcon from 'lucide-react-native/icons/image';
import ListIcon from 'lucide-react-native/icons/list';
import ListChecks from 'lucide-react-native/icons/list-checks';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import MessageSquareText from 'lucide-react-native/icons/message-square-text';
import Mic from 'lucide-react-native/icons/mic';
import Minus from 'lucide-react-native/icons/minus';
import MoveRight from 'lucide-react-native/icons/move-right';
import Pencil from 'lucide-react-native/icons/pencil';
import Plus from 'lucide-react-native/icons/plus';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import RepeatIcon from 'lucide-react-native/icons/repeat';
import RotateCcw from 'lucide-react-native/icons/rotate-ccw';
import Search from 'lucide-react-native/icons/search';
import Send from 'lucide-react-native/icons/send';
import Settings from 'lucide-react-native/icons/settings';
import StickyNote from 'lucide-react-native/icons/sticky-note';
import Sunrise from 'lucide-react-native/icons/sunrise';
import Tag from 'lucide-react-native/icons/tag';
import Trash2 from 'lucide-react-native/icons/trash-2';
import X from 'lucide-react-native/icons/x';
import { useApp } from '../state/app';

const ICONS = {
  alarm: AlarmClock, down: ArrowDown, back: ArrowLeft, forward: ArrowRight, up: ArrowUp, bell: Bell, calendar: CalendarIcon, check: Check, expand: ChevronDown, previous: ChevronLeft, next: ChevronRight, clock: Clock,
  offline: CloudOff, board: Columns3, flag: Flag, globe: Globe, history: History, home: House, list: ListIcon, tasks: ListChecks, chat: MessageCircle, minus: Minus, move: MoveRight, edit: Pencil, plus: Plus, sync: RefreshCw, repeat: RepeatIcon,
  undo: RotateCcw, search: Search, settings: Settings, copy: Copy, message: MessageSquareText, send: Send, notes: StickyNote, tag: Tag, trash: Trash2, close: X,
  mic: Mic, camera: Camera, image: ImageIcon, paste: ClipboardPaste, sunrise: Sunrise,
};
export type IconName = keyof typeof ICONS;
const MIRRORED = new Set<IconName>(['back', 'forward', 'previous', 'next', 'move', 'send']);

export function Icon({ name, size = 20, color, stroke = 1.9 }: { name: IconName; size?: number; color: string; stroke?: number }) {
  const { rtl } = useApp();
  const Svg = ICONS[name];
  const flip = MIRRORED.has(name) && (Platform.OS === 'web' ? rtl : I18nManager.isRTL);
  return <Svg size={size} color={color} strokeWidth={stroke} {...(flip ? { style: { transform: [{ scaleX: -1 }] } } : {})} />;
}
