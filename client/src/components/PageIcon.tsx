import {
  Briefcase,
  FileText,
  Folder,
  Kanban,
  LayoutGrid,
  Lightbulb,
  Video,
} from 'lucide-react';
import type { PageType } from '@shared/types';

export function PageIcon({
  icon,
  type,
  className = 'w-4 h-4',
}: {
  icon?: string;
  type: PageType;
  className?: string;
}) {
  switch (icon) {
    case 'lightbulb':
      return <Lightbulb className={className} />;
    case 'video':
      return <Video className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'layout-grid':
      return <LayoutGrid className={className} />;
    case 'folder':
      return <Folder className={className} />;
    case 'file-text':
      return <FileText className={className} />;
    case 'kanban':
      return <Kanban className={className} />;
    default:
      if (type === 'hub') return <Folder className={className} />;
      if (type === 'doc') return <FileText className={className} />;
      return <Kanban className={className} />;
  }
}
