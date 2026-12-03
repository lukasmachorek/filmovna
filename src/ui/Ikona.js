// SF Symbols (iOS). Na webu (jen náhled) se ukáže odpovídající Material symbol.
import { SymbolView } from 'expo-symbols';

const WEB = {
  'heart.fill': 'favorite', heart: 'favorite', xmark: 'close', 'arrow.uturn.backward': 'undo', magnifyingglass: 'search',
  gearshape: 'settings', safari: 'public', 'arrow.clockwise': 'refresh', 'checkmark.circle.fill': 'check_circle',
  checkmark: 'check', 'speaker.wave.2.fill': 'volume_up', 'captions.bubble.fill': 'closed_caption', textformat: 'text_fields',
  'arrow.down.circle.fill': 'download_for_offline', 'arrow.down.to.line': 'download', 'eye.fill': 'visibility',
  'exclamationmark.triangle.fill': 'warning', 'play.fill': 'play_arrow', 'pause.fill': 'pause', clock: 'schedule',
  'wifi.exclamationmark': 'wifi_off', 'chevron.right': 'chevron_right', film: 'movie', 'film.stack.fill': 'video_library',
  'rectangle.stack.fill': 'style', sparkles: 'auto_awesome', 'tray.full.fill': 'inbox', 'star.fill': 'star',
  'questionmark.circle': 'help', 'person.wave.2.fill': 'record_voice_over', trash: 'delete',
};

export default function Ikona({ name, size = 22, color, weight = 'regular', style }) {
  return (
    <SymbolView
      name={{ ios: name, web: WEB[name] || 'circle' }}
      size={size}
      tintColor={color}
      weight={weight}
      style={[{ width: size, height: size }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
