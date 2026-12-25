import { use, useState } from 'react';
import { applyProfile } from '../../domain/editing';
import { clientName } from '../../domain/library';
import { filledParts, isPartyFilled } from '../../domain/profile';
import type { Party, Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { showNotice } from '../../ui/notice';
import { LogoField } from '../profile/BrandFields';
import { PartyFields } from '../profile/PartyFields';
import { SettingsDialog } from '../settings/SettingsDialog';
import { useWorkspace } from '../workspace';
import { Editable, OpenPartsContext, Panel, ReadOnlyContext } from './parts';
import type { Edit } from './session';

interface SenderPanelProps {
  quote: Quote;
  edit: Edit;
  onChange: (field: keyof Party, value: string) => void;
  undoAction: { label: string; run: () => void } | undefined;
}

/** Folded up until asked for: the profile is the place to enter this, once for all quotes. */
export function SenderPanel({ quote, edit, onChange, undoAction }: SenderPanelProps) {
  const { t } = useI18n();
  const profile = useWorkspace((state) => state.settings.profile);
  const isReadOnly = use(ReadOnlyContext);
  const { opened, open } = use(OpenPartsContext);
  const [isSettingUp, setIsSettingUp] = useState(false);
  const filled = filledParts(profile);
  const hasProfile = Object.values(filled).includes(true);

  const apply = () => {
    edit((q) => applyProfile(q, profile));
    showNotice('success', t('editor.applyProfile.done'), undoAction);
  };
  const openButton = (label: string) => (
    <Button
      icon={isReadOnly ? 'eye' : 'pencil'}
      aria-label={`${label}: ${t('editor.sender')}`}
      onClick={() => {
        open('sender', true);
      }}
    >
      {label}
    </Button>
  );

  if (!opened.has('sender')) {
    if (isReadOnly || isPartyFilled(quote.sender)) {
      const name =
        clientName(quote.sender) || Object.values(quote.sender).find((value) => value.trim());
      return (
        <Panel
          part="sender"
          title={t('editor.sender')}
          summary={name ?? t('editor.optional.none')}
          actions={openButton(t(isReadOnly ? 'editor.sender.show' : 'editor.sender.edit'))}
        />
      );
    }
    return (
      <Panel part="sender" title={t('editor.sender')}>
        <p className="-mt-2 text-sm text-stone-700">
          {t(filled.sender ? 'editor.sender.ready' : 'editor.sender.tip')}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {filled.sender ? (
            <Button variant="primary" onClick={apply}>
              {t('editor.applyProfile')}
            </Button>
          ) : (
            <Button
              icon="settings"
              variant="primary"
              onClick={() => {
                setIsSettingUp(true);
              }}
            >
              {t('editor.sender.openSettings')}
            </Button>
          )}
          {openButton(t('editor.sender.here'))}
        </div>
        {isSettingUp && (
          <SettingsDialog
            onClose={() => {
              setIsSettingUp(false);
            }}
          />
        )}
      </Panel>
    );
  }

  return (
    <Panel part="sender" title={t('editor.sender')}>
      <Editable>
        {hasProfile && (
          <Button className="editor-only mb-4" onClick={apply}>
            {t('editor.applyProfile')}
          </Button>
        )}
        <PartyFields value={quote.sender} onChange={onChange} />
        <div className="mt-4">
          <LogoField
            value={quote.brand}
            onChange={(patch) => {
              edit((q) => ({ ...q, brand: { ...q.brand, ...patch } }), Object.keys(patch).join());
            }}
          />
        </div>
      </Editable>
    </Panel>
  );
}
