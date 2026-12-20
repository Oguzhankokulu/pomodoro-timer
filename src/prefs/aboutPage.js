import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gtk from 'gi://Gtk';

/**
 *
 * @param {Adw.PreferencesWindow} window
 * @param {any} metadata
 * @param {import('gi://Gio').default.File} dir
 */
export function createAboutPage(window, metadata, dir) {
    const page = new Adw.PreferencesPage({
        title: 'About',
        icon_name: 'help-about-symbolic',
    });

    // About section
    const aboutGroup = new Adw.PreferencesGroup({
        title: `Pomodoro Timer - v${metadata['version-name'] || ''}`,
        description: 'A simple and effective Pomodoro timer for GNOME Shell\n© 2025 Oguzhan Kokulu · Licensed under GPL-3.0',
    });
    page.add(aboutGroup);

    for (const [title, uri] of [
        ['Homepage', metadata.url],
        ['GNOME Extensions', 'https://extensions.gnome.org/extension/9157/pomodoro-timer/'],
        ['Release Notes', 'https://github.com/Oguzhankokulu/pomodoro-timer/releases'],
        ['Report an Issue/Feature Request', 'https://github.com/Oguzhankokulu/pomodoro-timer/issues'],
    ])
        aboutGroup.add(createLinkRow(window, title, uri));

    // Donations section
    const donateGroup = new Adw.PreferencesGroup({
        title: 'Support',
        description: 'Your support helps maintain and improve Pomodoro Timer, develop new features, and ensure smooth updates. Even a small donation makes a big difference!\n\nThank you for your support!',
    });
    page.add(donateGroup);

    const bmcUrl = 'https://buymeacoffee.com/oguzhankokl';

    const bmcBtnRow = new Adw.ActionRow({activatable: false});
    const bmcBtn = new Gtk.Button({
        halign: Gtk.Align.CENTER,
        hexpand: true,
    });
    bmcBtn.add_css_class('bmc-button');

    const bmcBox = new Gtk.Box({
        orientation: Gtk.Orientation.HORIZONTAL,
        spacing: 10,
        halign: Gtk.Align.CENTER,
    });
    bmcBox.append(new Gtk.Label({label: '☕'}));
    bmcBox.append(new Gtk.Label({label: 'Buy me a coffee'}));
    bmcBtn.set_child(bmcBox);

    const cssProvider = new Gtk.CssProvider();
    cssProvider.load_from_string(`
        button.bmc-button {
            background: #FF5F5F;
            color: #ffffff;
            font-family: Inter, sans-serif;
            font-weight: bold;
            font-size: 18px;
            padding: 16px 48px;
            border-radius: 14px;
            border-width: 0;
            border-style: none;
            min-height: 44px;
        }
        button.bmc-button:hover {
            background: #e04545;
        }
    `);
    Gtk.StyleContext.add_provider_for_display(
        Gdk.Display.get_default(),
        cssProvider,
        Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
    );

    bmcBtn.connect('clicked', () => {
        new Gtk.UriLauncher({uri: bmcUrl}).launch(window, null, null);
    });
    bmcBtnRow.set_child(bmcBtn);
    donateGroup.add(bmcBtnRow);

    // QR code
    const qrGroup = new Adw.PreferencesGroup({
        title: 'Scan to Donate',
    });
    page.add(qrGroup);

    const qrPath = dir.get_child('assets')
        .get_child('images').get_child('qr-code.png').get_path();
    const qrImage = Gtk.Picture.new_for_filename(qrPath);
    qrImage.set_content_fit(Gtk.ContentFit.CONTAIN);
    qrImage.set_size_request(300, 300);
    qrImage.set_margin_top(12);
    qrImage.set_margin_bottom(12);

    const qrRow = new Adw.ActionRow({activatable: false});
    qrRow.set_child(qrImage);
    qrGroup.add(qrRow);

    return page;
}

/**
 *
 * @param {Adw.PreferencesWindow} window
 * @param {string} title
 * @param {string} uri
 */
function createLinkRow(window, title, uri) {
    const row = new Adw.ActionRow({title, activatable: true});
    row.add_suffix(new Gtk.Image({
        icon_name: 'adw-external-link-symbolic',
        valign: Gtk.Align.CENTER,
    }));
    row.connect('activated', () => {
        new Gtk.UriLauncher({uri}).launch(window, null, null);
    });
    return row;
}
