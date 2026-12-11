import type { SVGProps } from 'react';

/** One consistent icon set: 24px grid, 2px rounded strokes, echoing the logo's line style. */
const Icon = ({ children, ...p }: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {children}
  </svg>
);

export const MagnifierIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21" /></Icon>;
export const PencilIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M4 20l1.2-4.6L15.8 4.8a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z" /><path d="M14 6.6l3.4 3.4" /></Icon>;
export const BulbIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z" /></Icon>;
export const BackIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M15 5l-7 7 7 7" /></Icon>;
export const FitIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></Icon>;
export const UploadIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></Icon>;
export const ShuffleIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M16 4h4v4M4 20 20 4M20 16v4h-4M15 15l5 5M4 4l5 5" /></Icon>;
export const PlayIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M7 4.5v15l12-7.5z" /></Icon>;
export const UserIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></Icon>;
export const UsersIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M15.5 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8" /></Icon>;
export const TrashIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></Icon>;
export const NextIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M9 5l7 7-7 7" /></Icon>;
export const DownloadIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M12 4v12M7 11l5 5 5-5M4 20h16" /></Icon>;
export const ShareIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M12 15V3M7.5 7.5 12 3l4.5 4.5" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></Icon>;
export const CrownIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M4 18h16M5 18 3.5 7.5l5 4L12 5l3.5 6.5 5-4L19 18" /></Icon>;
export const CloseIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M6 6l12 12M18 6 6 18" /></Icon>;
export const DoorIcon = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M14 4H6v16h8" /><path d="M11 12h10M17.5 8.5 21 12l-3.5 3.5" /></Icon>;
