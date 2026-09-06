import { FileText, Image as ImageIcon, Cpu } from 'lucide-react';

export const WORKLOAD_TYPES = [
  {
    id: 'pdf-resume',
    title: '📄 High-Res PDF Resume Generator',
    desc: 'Compiles vector layouts, renders typography, exports compressed PDF document.',
    tag: 'I/O & Compute Bound',
    icon: FileText,
  },
  {
    id: 'image-pipeline',
    title: '🖼️ Multi-Resolution Image Pipeline',
    desc: 'Lossless WebP compression, watermarking, and generation of 3 thumbnail variants.',
    tag: 'Memory Bound',
    icon: ImageIcon,
  },
  {
    id: 'ai-crunching',
    title: '🤖 Distributed AI Analytics Model',
    desc: 'Performs matrix vector transformations and aggregates inference probabilities.',
    tag: 'CPU Bound',
    icon: Cpu,
  },
];
