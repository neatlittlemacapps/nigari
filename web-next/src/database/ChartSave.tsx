import { useRef, useState } from 'react';
import { BACKGROUND_TOKEN, composePicture, copyPng, downloadPng, toPng, type PictureBackground, type PictureParts } from '../../../web/src/savePicture';
import { MenuIcon } from '../editor/menuIcons';
import { t } from '../i18n';
import { Button } from '../ui/Button';
import { PanelSection, SelectSetting, Setting } from '../ui/PanelParts';
import { EditorPanel } from '../ui/ValueEditor';
import { selectLabels } from './PropertySettings';

// The chart as a picture (spec 036, T042), by web/'s savePicture.ts: a
// background, then copied or kept as a file. For everybody who sees the chart:
// nothing that is stored changes.

const BACKGROUNDS = (): { key: PictureBackground; text: string }[] => [
  { key: 'surface', text: t('Page') },
  { key: '1', text: t('Orange') },
  { key: '2', text: t('Blue') },
  { key: '3', text: t('Pink') },
  { key: '4', text: t('Yellow') },
];

export type ChartSaveProps = {
  /** The view's: what the file is called. */
  name: string;
  phone: boolean;
  /** What the chart hands over; null while there is none. */
  picture: () => PictureParts | null;
  onSay: (text: string) => void;
  /** Something was done. */
  onNote: (text: string) => void;
};

export function ChartSave({ name, phone, picture, onSay, onNote }: ChartSaveProps) {
  const [open, setOpen] = useState(false);
  const [background, setBackground] = useState<PictureBackground>('surface');
  const button = useRef<HTMLButtonElement>(null);
  const make = async (then: (blob: Blob) => Promise<void> | void) => {
    const parts = picture();
    setOpen(false);
    if (!parts) return onSay(t('There is no chart to save yet.'));
    try {
      await then(await toPng(composePicture(parts, parts.token(BACKGROUND_TOKEN[background]))));
    } catch {
      onSay(t('Something went wrong. Try again.'));
    }
  };
  const copy = () =>
    make(async (blob) => {
      try {
        await copyPng(blob);
        onNote(t('Chart copied as a picture.'));
      } catch {
        // No permission, an http address, no pictures on this clipboard: the
        // file is had all the same.
        downloadPng(blob, name);
        onNote(t('This browser does not allow copying a picture, so it was downloaded instead.'));
      }
    });
  const size = phone ? 'finger' : 'sm';
  return (
    <>
      <Button ref={button} emphasis="low" size={size} icon={<MenuIcon fn="saveChart" />} label={t('Save chart as')} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} />
      <EditorPanel open={open} onClose={() => setOpen(false)} from={button} sheet={phone} label={t('Save chart as')} doneLabel={t('Done')} head={{}}>
        <PanelSection>
          <Setting label={t('Background')} finger={phone}>
            <SelectSetting label={t('Background')} choices={BACKGROUNDS()} value={[background]} placeholder={t('Page')} finger={phone} labels={selectLabels()} onPick={(key) => setBackground(key as PictureBackground)} />
          </Setting>
          <div className="flex flex-wrap gap-100 pt-100">
            <Button size={size} onClick={() => void copy()}>
              {t('Copy as PNG')}
            </Button>
            <Button size={size} onClick={() => void make((blob) => downloadPng(blob, name))}>
              {t('Download PNG')}
            </Button>
          </div>
        </PanelSection>
      </EditorPanel>
    </>
  );
}
