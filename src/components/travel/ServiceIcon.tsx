import { BedDouble, BusFront, Palmtree, Plane, TrainFront, type LucideIcon } from "lucide-react";
import type { TravelService } from "@/lib/travel";

export const SERVICE_ICON: Record<TravelService, LucideIcon> = {
  train: TrainFront,
  flight: Plane,
  bus: BusFront,
  hotel: BedDouble,
  holiday: Palmtree,
};

export function ServiceIcon({ service, className }: { service: TravelService; className?: string }) {
  const Icon = SERVICE_ICON[service];
  return <Icon className={className} aria-hidden />;
}
