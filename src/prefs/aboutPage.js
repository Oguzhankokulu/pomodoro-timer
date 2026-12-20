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

    loadStyles();
    donateGroup.add(createSupportCard(window));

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
 */
function createSupportCard(window) {
    const bmcUrl = 'https://buymeacoffee.com/oguzhankokl';

    const box = new Gtk.Box({
        spacing: 18,
        margin_top: 18,
        margin_bottom: 18,
        margin_start: 18,
        margin_end: 18,
    });

    const iconBox = new Adw.Bin({
        valign: Gtk.Align.CENTER,
        css_classes: ['bmc-icon'],
        child: new Gtk.Image({
            icon_name: 'pomodoro-coffee-symbolic',
            pixel_size: 32,
            halign: Gtk.Align.CENTER,
            valign: Gtk.Align.CENTER,
        }),
    });
    box.append(iconBox);

    const column = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 2,
        hexpand: true,
        valign: Gtk.Align.CENTER,
    });
    box.append(column);

    column.append(new Gtk.Label({
        label: 'Enjoying Pomodoro Timer?',
        xalign: 0,
        wrap: true,
        css_classes: ['title-4'],
    }));
    column.append(new Gtk.Label({
        label: 'A coffee keeps it free and growing',
        xalign: 0,
        wrap: true,
        css_classes: ['dim-label', 'caption'],
    }));

    const bmcBtn = new Gtk.Button({
        label: 'Buy Me a Coffee',
        halign: Gtk.Align.START,
        margin_top: 8,
        tooltip_text: bmcUrl.replace('https://', ''),
        css_classes: ['bmc-button'],
    });
    bmcBtn.connect('clicked', () => {
        new Gtk.UriLauncher({uri: bmcUrl}).launch(window, null, null);
    });
    column.append(bmcBtn);

    return new Adw.PreferencesRow({activatable: false, child: box});
}

/**
 *
 */
function loadStyles() {
    const cssProvider = new Gtk.CssProvider();
    cssProvider.load_from_string(`
        .bmc-icon {
            min-width: 64px;
            min-height: 64px;
            border-radius: 999px;
            background: alpha(#e74c3c, 0.15);
            color: #e74c3c;
        }
        button.bmc-button {
            border-radius: 999px;
            padding: 6px 20px;
            font-weight: bold;
            color: #ffffff;
            background-color: #e74c3c;
            background-image: none;
            border: none;
            transition: background-color 150ms ease;
        }
        button.bmc-button:hover {
            background-color: #ec7063;
        }
        button.bmc-button:active {
            background-color: #c0392b;
        }
    `);
    Gtk.StyleContext.add_provider_for_display(
        Gdk.Display.get_default(),
        cssProvider,
        Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
    );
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
