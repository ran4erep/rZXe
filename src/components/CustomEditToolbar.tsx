import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Check,
  Gamepad2,
  Keyboard,
  MousePointer,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ControlButtonSize,
  CustomControlProfile,
  CustomProfilesState,
  getTargetDisplayLabel,
  StickDirection,
} from '../emulator/customProfiles';
import { CustomSelect } from './CustomSelect';

export type CustomSelection =
  | { kind: 'button'; id: string }
  | { kind: 'stick' }
  | null;

interface CustomEditToolbarProps {
  profilesState: CustomProfilesState;
  activeProfile: CustomControlProfile;
  selection: CustomSelection;
  onSelectProfile: (profileId: string) => void;
  onCreateProfile: (name: string) => void;
  onRenameProfile: (name: string) => void;
  onDeleteProfile: () => void;
  onAddButton: () => void;
  onAddMouseButton: (button: 'left' | 'right') => void;
  onAddStick: () => void;
  onDeleteSelected: () => void;
  onOpenButtonPicker: (buttonId: string) => void;
  onOpenStickDirPicker: (dir: StickDirection) => void;
  onChangeSelectedSize: (size: ControlButtonSize) => void;
  onDone: () => void;
  fullscreenOverlay?: boolean;
  fullscreenDock?: 'top' | 'bottom';
  onToggleFullscreenDock?: () => void;
}

export const CustomEditToolbar: React.FC<CustomEditToolbarProps> = ({
  profilesState,
  activeProfile,
  selection,
  onSelectProfile,
  onCreateProfile,
  onRenameProfile,
  onDeleteProfile,
  onAddButton,
  onAddMouseButton,
  onAddStick,
  onDeleteSelected,
  onOpenButtonPicker,
  onOpenStickDirPicker,
  onChangeSelectedSize,
  onDone,
  fullscreenOverlay = false,
  fullscreenDock = 'top',
  onToggleFullscreenDock,
}) => {
  const [formMode, setFormMode] = useState<'new' | 'rename' | null>(null);
  const [mouseMenuOpen, setMouseMenuOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (formMode) {
      nameInputRef.current?.focus();
    }
  }, [formMode]);

  const selectedButton =
    selection?.kind === 'button'
      ? activeProfile.buttons.find((b) => b.id === selection.id) ?? null
      : null;
  const stickSelected = selection?.kind === 'stick' && activeProfile.stick !== null;

  const currentSize: ControlButtonSize | null = selectedButton
    ? selectedButton.size
    : stickSelected && activeProfile.stick
      ? activeProfile.stick.size
      : null;

  const dirIcons: Array<{ dir: StickDirection; arrow: string; label: string }> = [
    { dir: 'up', arrow: '▲', label: 'Стик вверх' },
    { dir: 'down', arrow: '▼', label: 'Стик вниз' },
    { dir: 'left', arrow: '◀', label: 'Стик влево' },
    { dir: 'right', arrow: '▶', label: 'Стик вправо' },
  ];

  return (
    <div
      data-native-tap="true"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className={`shrink-0 px-2 py-1.5 flex flex-col gap-1.5 z-30 select-none touch-manipulation pointer-events-auto bg-[#14161b]/88 backdrop-blur-sm ${
        fullscreenOverlay
          ? fullscreenDock === 'bottom'
            ? 'border-t border-white/15 shadow-lg'
            : 'border-b border-white/15 shadow-lg'
          : ''
      }`}
      role="toolbar"
      aria-label="Редактор кастомного управления"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        {/* Profile Controls */}
        <div className="flex items-center gap-1 flex-wrap">
          <CustomSelect
            ariaLabel="Выбрать профиль управления"
            value={profilesState.activeProfileId}
            options={profilesState.profiles.map((p) => ({ value: p.id, label: p.name }))}
            onChange={onSelectProfile}
            className="min-w-[115px] max-w-[165px]"
          />

          <button
            type="button"
            onClick={() => {
              setNameDraft('');
              setFormMode('new');
            }}
            aria-label="Новый профиль"
            title="Создать профиль"
            className="h-8 px-2 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] font-semibold text-zinc-100 flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Профиль</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setNameDraft(activeProfile.name);
              setFormMode('rename');
            }}
            aria-label="Переименовать профиль"
            title="Переименовать профиль"
            className="h-8 w-8 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>

          {profilesState.profiles.length > 1 && (
            <button
              type="button"
              onClick={onDeleteProfile}
              aria-label="Удалить профиль"
              title="Удалить профиль"
              className="h-8 w-8 rounded-md bg-zinc-800 hover:bg-red-950/80 text-zinc-300 hover:text-red-300 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Element Addition + Done */}
        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setMouseMenuOpen(false);
              onAddButton();
            }}
            className="h-8 px-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] font-semibold text-zinc-100 flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-amber-400" />
            <span>Кнопка</span>
          </button>

          <button
            type="button"
            aria-expanded={mouseMenuOpen}
            onClick={() => setMouseMenuOpen((v) => !v)}
            className={`h-8 px-2.5 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
              mouseMenuOpen
                ? 'bg-amber-500 text-zinc-950'
                : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
            }`}
          >
            <MousePointer className={`w-3.5 h-3.5 ${mouseMenuOpen ? 'text-zinc-950' : 'text-amber-400'}`} />
            <span>+ Мышь</span>
          </button>

          {activeProfile.stick === null && (
            <button
              type="button"
              onClick={() => {
                setMouseMenuOpen(false);
                onAddStick();
              }}
              className="h-8 px-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] font-semibold text-zinc-100 flex items-center gap-1 cursor-pointer"
            >
              <Gamepad2 className="w-3.5 h-3.5 text-amber-400" />
              <span>+ Стик</span>
            </button>
          )}

          {fullscreenOverlay && onToggleFullscreenDock && (
            <button
              type="button"
              data-testid="custom-toolbar-dock-toggle"
              onClick={onToggleFullscreenDock}
              aria-label={
                fullscreenDock === 'top'
                  ? 'Переместить панель редактора вниз'
                  : 'Переместить панель редактора вверх'
              }
              title={fullscreenDock === 'top' ? 'Панель вниз' : 'Панель вверх'}
              className="h-8 w-8 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              {fullscreenDock === 'top' ? (
                <ArrowDownToLine className="w-3.5 h-3.5" />
              ) : (
                <ArrowUpToLine className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onDone}
            className="h-8 px-3 rounded-md bg-red-600 hover:bg-red-500 text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Готово</span>
          </button>
        </div>
      </div>

      {/* Quick Mouse Button Creator Row */}
      {mouseMenuOpen && (
        <div className="pt-1 border-t border-white/10 flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[11px] font-semibold text-zinc-400">
            Добавить кнопку мыши:
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { button: 'left', label: 'ЛКМ (левая)' },
                { button: 'right', label: 'ПКМ (правая)' },
              ] as const
            ).map((item) => (
              <button
                key={item.button}
                type="button"
                onClick={() => {
                  onAddMouseButton(item.button);
                  setMouseMenuOpen(false);
                }}
                className="h-7 px-2.5 rounded-md bg-zinc-200 hover:bg-white text-zinc-950 text-[11px] font-semibold cursor-pointer"
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMouseMenuOpen(false)}
              aria-label="Скрыть меню кнопок мыши"
              className="h-7 w-7 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Contextual row for selected Button or Stick */}
      {(selectedButton || stickSelected) && (
        <div className="pt-1 border-t border-white/10 flex flex-wrap items-center justify-between gap-1.5">
          {selectedButton && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onOpenButtonPicker(selectedButton.id)}
                className="h-7 px-2.5 rounded-md bg-zinc-700 hover:bg-zinc-600 text-[11px] font-semibold text-zinc-100 flex items-center gap-1.5 cursor-pointer"
              >
                {selectedButton.target.kind === 'mouse' ? (
                  <MousePointer className="w-3.5 h-3.5 text-amber-400" />
                ) : selectedButton.target.kind === 'joy' ? (
                  <Gamepad2 className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Keyboard className="w-3.5 h-3.5 text-amber-400" />
                )}
                <span>
                  {selectedButton.target.kind === 'mouse'
                    ? 'Мышь'
                    : selectedButton.target.kind === 'joy'
                      ? 'Джойстик'
                      : selectedButton.target.kind === 'combo'
                        ? 'Сочетание'
                        : 'Клавиша'}
                  : {getTargetDisplayLabel(selectedButton.target, selectedButton.label)}
                </span>
              </button>
            </div>
          )}

          {stickSelected && activeProfile.stick && (
            <div className="flex items-center gap-1 flex-wrap">
              {dirIcons.map(({ dir, arrow, label }) => (
                <button
                  key={dir}
                  type="button"
                  aria-label={label}
                  onClick={() => onOpenStickDirPicker(dir)}
                  className="h-7 px-2 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-[11px] font-semibold text-zinc-100 flex items-center gap-1 cursor-pointer"
                >
                  <span className="text-amber-400">{arrow}</span>
                  <span>{getTargetDisplayLabel(activeProfile.stick![dir])}</span>
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            {currentSize && (
              <div className="flex items-center gap-0.5 bg-zinc-900 p-0.5 rounded-md border border-white/10">
                {(['sm', 'md', 'lg'] as ControlButtonSize[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onChangeSelectedSize(s)}
                    className={`h-6 px-2 rounded text-[10px] font-semibold uppercase cursor-pointer ${
                      currentSize === s ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={onDeleteSelected}
              aria-label={stickSelected ? 'Удалить стик' : 'Удалить выбранную кнопку'}
              className="h-7 px-2 rounded-md bg-red-950/70 hover:bg-red-900/80 text-red-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Удалить</span>
            </button>
          </div>
        </div>
      )}

      {/* Inline Create / Rename Profile Form */}
      {formMode && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = nameDraft.trim();
            if (!trimmed) return;
            if (formMode === 'new') onCreateProfile(trimmed);
            else onRenameProfile(trimmed);
            setFormMode(null);
          }}
          className="pt-1 border-t border-white/10 flex items-center gap-1.5"
        >
          <input
            ref={nameInputRef}
            type="text"
            autoFocus
            maxLength={40}
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            placeholder={formMode === 'new' ? 'Название нового профиля...' : 'Новое имя профиля...'}
            className="flex-1 h-8 px-2.5 rounded-md bg-zinc-900 border border-white/15 text-xs text-zinc-100 select-text focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            className="h-8 px-3 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer"
          >
            Сохранить
          </button>
          <button
            type="button"
            onClick={() => setFormMode(null)}
            aria-label="Отменить"
            className="h-8 w-8 rounded-md bg-zinc-800 text-zinc-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </form>
      )}
    </div>
  );
};
