import React from 'react';
import { Backpack, Crosshair, PackageMinus, PlusCircle, X } from 'lucide-react';
import { ITEM_CATALOG, MAX_INVENTORY_SLOTS, isAmmoItem } from '../../shared/items.ts';
import type {
  EquippedWeaponState,
  InventoryItem,
  InventoryItemKind,
} from '../../shared/types.ts';
import { AMMO_CATALOG, WEAPON_CATALOG } from '../../shared/weapons.ts';

interface InventoryDrawerProps {
  open: boolean;
  inventory: InventoryItem[];
  weapons: Array<EquippedWeaponState | null>;
  activeWeaponSlot: 0 | 1;
  health: number;
  maxHealth: number;
  onUseItem: (kind: InventoryItemKind) => void;
  onDropItem: (kind: InventoryItemKind) => void;
  onSwitchWeaponSlot: (slot: 0 | 1) => void;
  onDropWeaponSlot: (slot: 0 | 1) => void;
  onClose: () => void;
}

export const InventoryDrawer: React.FC<InventoryDrawerProps> = ({
  open,
  inventory,
  weapons,
  activeWeaponSlot,
  health,
  maxHealth,
  onUseItem,
  onDropItem,
  onSwitchWeaponSlot,
  onDropWeaponSlot,
  onClose,
}) => {
  if (!open) return null;

  const getReserveCount = (ammoKind: keyof typeof AMMO_CATALOG): number => {
    const entry = inventory.find((i) => i.kind === ammoKind);
    return entry ? entry.quantity : 0;
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55 pointer-events-auto">
      <div className="w-full max-w-lg rounded-2xl bg-[#111820] border border-white/15 p-4 sm:p-5 flex flex-col gap-3.5 shadow-2xl max-h-[88vh]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Backpack className="w-5 h-5 text-amber-400" />
            <h2 className="font-display text-2xl font-bold text-slate-50 tracking-wide">
              Field Loadout & Backpack
            </h2>
            <span className="font-mono-tabular text-xs text-slate-400">
              {inventory.length}/{MAX_INVENTORY_SLOTS}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inventory"
            className="min-w-[44px] min-h-[44px] rounded-lg bg-[#19222d] hover:bg-[#222e3c] flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Equipped Weapons Section */}
        <div className="flex flex-col gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Equipped Weapons
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {([0, 1] as const).map((slotIdx) => {
              const weapon = weapons[slotIdx];
              const spec = weapon ? WEAPON_CATALOG[weapon.weaponId] : null;
              const isActive = activeWeaponSlot === slotIdx;

              return (
                <div
                  key={slotIdx}
                  className={`rounded-xl border px-3 py-2.5 flex flex-col gap-2 ${
                    isActive
                      ? 'bg-[#17212c] border-amber-400/70'
                      : 'bg-[#0b1015] border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Crosshair className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {spec ? spec.name : `Slot ${slotIdx + 1} · Empty`}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-[10px] font-semibold uppercase text-sky-300">
                      {spec ? spec.category : '-'}
                    </span>
                  </div>

                  {weapon && spec ? (
                    <>
                      <div className="flex items-center justify-between text-[11px] text-slate-300 font-mono-tabular">
                        <span>
                          Mag: <strong className="text-white">{weapon.ammoInMag}</strong>/{spec.magSize}
                        </span>
                        <span>
                          Reserve: <strong className="text-amber-300">{getReserveCount(spec.ammoKind)}</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isActive}
                          onClick={() => onSwitchWeaponSlot(slotIdx)}
                          className="flex-1 min-h-[34px] rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-emerald-700/70 disabled:text-emerald-100 text-slate-950 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default"
                        >
                          {isActive ? 'Equipped' : 'Equip'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDropWeaponSlot(slotIdx)}
                          className="min-h-[34px] px-2.5 rounded-lg bg-[#1d2733] hover:bg-[#2a3747] text-slate-200 text-xs font-medium flex items-center gap-1 cursor-pointer"
                        >
                          <PackageMinus className="w-3.5 h-3.5" />
                          <span>Drop</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Pick up a weapon in the test grounds to fill this slot.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Supplies & Ammo Packs */}
        <div className="flex flex-col gap-1.5 min-h-0 flex-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Supplies & Ammunition
          </span>
          <div className="overflow-y-auto flex flex-col gap-2 pr-0.5">
            {inventory.length === 0 ? (
              <div className="rounded-xl bg-[#0b1015] border border-white/10 p-6 text-center text-sm text-slate-400">
                Backpack is empty. Walk near supply items or ammo packs and press F or tap Pick Up.
              </div>
            ) : (
              inventory.map((slot) => {
                const meta = ITEM_CATALOG[slot.kind];
                const ammoEntry = isAmmoItem(slot.kind);
                const canUse =
                  !ammoEntry &&
                  ((meta.healAmount > 0 && health < maxHealth) || meta.staminaAmount > 0);

                return (
                  <div
                    key={slot.kind}
                    className="rounded-xl bg-[#0b1015] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-3 h-8 rounded-sm shrink-0"
                        style={{ backgroundColor: meta.colorHex }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-100 truncate">
                            {meta.name}
                          </span>
                          <span className="font-mono-tabular text-xs font-semibold text-amber-400">
                            x{slot.quantity}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 truncate">{meta.description}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!ammoEntry && (meta.healAmount > 0 || meta.staminaAmount > 0) && (
                        <button
                          type="button"
                          disabled={!canUse}
                          onClick={() => onUseItem(slot.kind)}
                          className="min-h-[38px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          <span>Use</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDropItem(slot.kind)}
                        className="min-h-[38px] px-3 rounded-lg bg-[#1d2733] hover:bg-[#2a3747] text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <PackageMinus className="w-3.5 h-3.5" />
                        <span>Drop</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <p className="text-xs text-slate-400">
          Press Tab or I to toggle · Drop returns items or weapons to the 3D world.
        </p>
      </div>
    </div>
  );
};
