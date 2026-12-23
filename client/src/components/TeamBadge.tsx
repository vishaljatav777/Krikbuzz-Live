interface TeamBadgeProps {
  code: string;
  size?: 'sm' | 'md' | 'lg';
}

const TEAM_COLORS: Record<string, { bg: string; text: string; ring: string }> = {
  IND: { bg: 'bg-[#1D4ED8]', text: 'text-white', ring: 'ring-[#1D4ED8]/20' },
  AUS: { bg: 'bg-[#F59E0B]', text: 'text-[#172B4D]', ring: 'ring-[#F59E0B]/25' },
  SL: { bg: 'bg-[#1E3A8A]', text: 'text-[#FDE047]', ring: 'ring-[#1E3A8A]/20' },
  ENG: { bg: 'bg-[#DC2626]', text: 'text-white', ring: 'ring-[#DC2626]/20' },
  SA: { bg: 'bg-[#15803D]', text: 'text-[#FEF08A]', ring: 'ring-[#15803D]/20' },
};

export function TeamBadge({ code, size = 'md' }: TeamBadgeProps) {
  const upper = (code || 'T').toUpperCase().slice(0, 3);
  const style = TEAM_COLORS[upper] ?? {
    bg: 'bg-[#E2E8F0]',
    text: 'text-[#172B4D]',
    ring: 'ring-[#CBD5E1]',
  };
  const dims =
    size === 'sm'
      ? 'h-6 w-6 text-[9px] rounded-md'
      : size === 'lg'
        ? 'h-11 w-11 text-xs rounded-xl'
        : 'h-8 w-8 text-[10px] rounded-lg';

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center font-mono font-extrabold tracking-tight ring-1 ${style.bg} ${style.text} ${style.ring} ${dims}`}
    >
      {upper}
    </span>
  );
}
