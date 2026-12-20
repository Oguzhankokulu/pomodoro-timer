import GObject from 'gi://GObject';
import * as Dialog from 'resource:///org/gnome/shell/ui/dialog.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

// Dialog shown when user returns from idle in "ask-on-return" mode
export const AwayDialog = GObject.registerClass(
    {GTypeName: 'PomodoroTimerAwayDialog'},
    class AwayDialog extends ModalDialog.ModalDialog {
        constructor(idleDuration) {
            super({destroyOnClose: true});

            const mins = Math.floor(idleDuration / 60);
            const secs = idleDuration % 60;
            const timeStr = mins > 0
                ? `${mins} minute${mins !== 1 ? 's' : ''}${secs > 0 ? ` ${secs}s` : ''}`
                : `${secs} second${secs !== 1 ? 's' : ''}`;

            const content = new Dialog.MessageDialogContent({
                title: 'Welcome Back!',
                description: `You were away for ${timeStr}.\nWhat should we do with this time?`,
            });
            this.contentLayout.add_child(content);

            this._choice = 'discard';

            this.addButton({
                label: 'Discard Time',
                action: () => {
                    this._choice = 'discard';
                    this.close();
                },
                default: true,
            });

            this.addButton({
                label: 'Keep as Focus Time',
                action: () => {
                    this._choice = 'keep';
                    this.close();
                },
            });
        }

        get choice() {
            return this._choice;
        }
    });
