import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';

const CHART_HEIGHT = 176;
const TOP_PADDING = 24;
const BOTTOM_PADDING = 26;
const SIDE_PADDING = 4;
const MAX_BAR_WIDTH = 40;
const BAR_RADIUS = 6;
const STUB_HEIGHT = 2;
const MIN_BAR_HEIGHT = 4;
const MIN_FONT_SIZE = 9;
const AXIS_FONT_SIZE = 11;
const VALUE_FONT_SIZE = 10;
const LABEL_GAP = 4;

/**
 *
 * @param {import('../statsTracker.js').StatsTracker} statsTracker
 */
export function createStatsPage(statsTracker) {
    loadStyles();

    const page = new Adw.PreferencesPage({
        title: 'Statistics',
        icon_name: 'pomodoro-statistics-symbolic',
    });

    const allTime = statsTracker.getAllTimeStats();
    const taskStats = statsTracker.getTaskCompletionStats();
    const efficiency = statsTracker.getEfficiency();

    page.add(createOverviewGroup(allTime, taskStats));
    page.add(createChartGroup(statsTracker));
    page.add(createTasksGroup(taskStats, efficiency));

    return page;
}

/**
 * Register custom CSS rules for the statistics page.
 */
function loadStyles() {
    const cssProvider = new Gtk.CssProvider();
    cssProvider.load_from_string(`
        .stats-tile {
            padding: 14px 16px;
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
 * @param {{totalSessions: number, totalHours: number, currentStreak: number, bestStreak: number}} allTime
 * @param {{totalCompleted: number, avgDifficulty: number, avgPomodoros: number}} taskStats
 */
function createOverviewGroup(allTime, taskStats) {
    const group = new Adw.PreferencesGroup();
    const grid = new Gtk.Grid({
        column_homogeneous: true,
        row_homogeneous: true,
        column_spacing: 12,
        row_spacing: 12,
    });

    grid.attach(createStatTile('Focus Time', `${allTime.totalHours} h`, 'all time'), 0, 0, 1, 1);
    grid.attach(createStatTile('Sessions', `${allTime.totalSessions}`, 'all time'), 1, 0, 1, 1);
    grid.attach(
        createStatTile(
            'Current Streak',
            formatDays(allTime.currentStreak),
            `Best: ${formatDays(allTime.bestStreak)}`
        ),
        0, 1, 1, 1
    );
    grid.attach(createStatTile('Tasks Completed', `${taskStats.totalCompleted}`, 'all time'), 1, 1, 1, 1);

    group.add(grid);
    return group;
}

/**
 *
 * @param {string} caption
 * @param {string} value
 * @param {string} detail
 */
function createStatTile(caption, value, detail) {
    const box = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 4,
        hexpand: true,
        css_classes: ['card', 'stats-tile'],
    });

    box.append(new Gtk.Label({
        label: caption,
        xalign: 0,
        css_classes: ['dim-label', 'caption'],
    }));
    box.append(new Gtk.Label({
        label: value,
        xalign: 0,
        css_classes: ['title-1', 'numeric'],
    }));
    box.append(new Gtk.Label({
        label: detail,
        xalign: 0,
        css_classes: ['dim-label', 'caption', 'numeric'],
    }));

    return box;
}

/**
 *
 * @param {import('../statsTracker.js').StatsTracker} statsTracker
 */
function createChartGroup(statsTracker) {
    const group = new Adw.PreferencesGroup({title: 'Activity'});
    const periods = [
        {label: 'Week', suffix: 'last 7 days', entries: toChartData(statsTracker.getWeekStats())},
        {label: 'Month', suffix: 'last 4 weeks', entries: toChartData(statsTracker.getMonthStats())},
        {label: 'Year', suffix: 'last 12 months', entries: toChartData(statsTracker.getYearStats())},
    ];
    let activePeriod = periods[0];

    const cardBox = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 12,
        margin_top: 16,
        margin_bottom: 16,
        margin_start: 16,
        margin_end: 16,
    });

    const totalLabel = new Gtk.Label({
        xalign: 0,
        css_classes: ['dim-label', 'numeric'],
    });
    cardBox.append(totalLabel);

    const drawArea = new Gtk.DrawingArea({
        content_height: CHART_HEIGHT,
        hexpand: true,
        css_classes: ['accent'],
    });
    drawArea.set_draw_func((area, cr, width, height) => {
        drawChart(area, cr, width, height, activePeriod.entries, cardBox.get_color());
    });
    cardBox.append(drawArea);

    const updatePeriod = () => {
        const totalMinutes = activePeriod.entries.reduce((sum, e) => sum + e.value, 0);
        totalLabel.label = `${formatTotalDuration(totalMinutes)} in the ${activePeriod.suffix}`;
        drawArea.queue_draw();
    };

    group.set_header_suffix(createPeriodSwitcher(periods, period => {
        activePeriod = period;
        updatePeriod();
    }));

    updatePeriod();
    group.add(new Adw.PreferencesRow({activatable: false, child: cardBox}));
    return group;
}

/**
 *
 * @param {{label: string, suffix: string, entries: {label: string, value: number}[]}[]} periods
 * @param {Function} onSelect
 */
function createPeriodSwitcher(periods, onSelect) {
    const box = new Gtk.Box({
        css_classes: ['linked'],
        valign: Gtk.Align.CENTER,
    });

    let firstButton = null;
    for (const period of periods) {
        const button = new Gtk.ToggleButton({
            label: period.label,
            active: firstButton === null,
        });
        if (firstButton)
            button.set_group(firstButton);
        else
            firstButton = button;

        button.connect('toggled', () => {
            if (button.active)
                onSelect(period);
        });
        box.append(button);
    }

    return box;
}

/**
 *
 * @param {{totalCompleted: number, avgDifficulty: number, avgPomodoros: number}} taskStats
 * @param {number} efficiency
 */
function createTasksGroup(taskStats, efficiency) {
    const group = new Adw.PreferencesGroup({title: 'Tasks'});

    group.add(createValueRow('Average Difficulty', `${taskStats.avgDifficulty}`, 'Out of 10'));
    group.add(createValueRow('Average Pomodoros per Task', `${taskStats.avgPomodoros}`));
    group.add(createValueRow(
        'Efficiency Score',
        `${efficiency}`,
        'Difficulty finished per pomodoro, higher is better'
    ));

    return group;
}

/**
 *
 * @param {string} title
 * @param {string} value
 * @param {string} [subtitle]
 */
function createValueRow(title, value, subtitle) {
    const row = new Adw.ActionRow(subtitle ? {title, subtitle} : {title});
    row.add_suffix(new Gtk.Label({
        label: value,
        valign: Gtk.Align.CENTER,
        css_classes: ['dim-label', 'numeric'],
    }));
    return row;
}

/**
 *
 * @param {Gtk.DrawingArea} area
 * @param {any} cr
 * @param {number} width
 * @param {number} height
 * @param {{label: string, value: number}[]} entries
 * @param {Gdk.RGBA} textColor
 */
function drawChart(area, cr, width, height, entries, textColor) {
    const layout = area.create_pango_layout('');
    const fontDesc = layout.get_context().get_font_description().copy();
    const maxVal = Math.max(0, ...entries.map(e => e.value));

    if (maxVal === 0)
        drawEmptyState(cr, layout, fontDesc, width, height, textColor);
    else
        drawBars(cr, layout, fontDesc, width, height, entries, maxVal, area.get_color(), textColor);

    cr.$dispose();
}

/**
 *
 * @param {any} cr
 * @param {Pango.Layout} layout
 * @param {Pango.FontDescription} fontDesc
 * @param {number} width
 * @param {number} height
 * @param {Gdk.RGBA} textColor
 */
function drawEmptyState(cr, layout, fontDesc, width, height, textColor) {
    fontDesc.set_absolute_size(13 * Pango.SCALE);
    layout.set_font_description(fontDesc);
    layout.set_text('No sessions yet', -1);

    const [textW, textH] = layout.get_pixel_size();
    cr.setSourceRGBA(textColor.red, textColor.green, textColor.blue, textColor.alpha * 0.55);
    cr.moveTo(Math.round((width - textW) / 2), Math.round((height - textH) / 2));
    PangoCairo.show_layout(cr, layout);
}

/**
 *
 * @param {any} cr
 * @param {Pango.Layout} layout
 * @param {Pango.FontDescription} fontDesc
 * @param {number} width
 * @param {number} height
 * @param {{label: string, value: number}[]} entries
 * @param {number} maxVal
 * @param {Gdk.RGBA} accentColor
 * @param {Gdk.RGBA} textColor
 */
function drawBars(cr, layout, fontDesc, width, height, entries, maxVal, accentColor, textColor) {
    const barCount = entries.length;
    const chartWidth = width - SIDE_PADDING * 2;
    const baselineY = height - BOTTOM_PADDING;
    const chartHeight = baselineY - TOP_PADDING;
    const slotWidth = chartWidth / barCount;
    const barWidth = Math.min(MAX_BAR_WIDTH, slotWidth * 0.62);

    const lineY = Math.floor(baselineY) + 0.5;
    cr.setSourceRGBA(textColor.red, textColor.green, textColor.blue, textColor.alpha * 0.15);
    cr.setLineWidth(1);
    cr.moveTo(SIDE_PADDING, lineY);
    cr.lineTo(width - SIDE_PADDING, lineY);
    cr.stroke();

    const barTops = [];
    for (let i = 0; i < barCount; i++) {
        const centerX = SIDE_PADDING + (i + 0.5) * slotWidth;
        const barX = centerX - barWidth / 2;
        const value = entries[i].value;

        if (value > 0) {
            const barH = Math.max(MIN_BAR_HEIGHT, (value / maxVal) * chartHeight);
            const barY = baselineY - barH;
            const opacity = i === barCount - 1 ? 1 : 0.45;
            cr.setSourceRGBA(
                accentColor.red, accentColor.green, accentColor.blue, accentColor.alpha * opacity
            );
            fillRoundedTopRect(cr, barX, barY, barWidth, barH, BAR_RADIUS);
            barTops.push(barY);
        } else {
            const stubY = baselineY - STUB_HEIGHT;
            cr.setSourceRGBA(
                accentColor.red, accentColor.green, accentColor.blue, accentColor.alpha * 0.15
            );
            fillRoundedTopRect(cr, barX, stubY, barWidth, STUB_HEIGHT, 1);
            barTops.push(stubY);
        }
    }

    const axisFontSize = fitFontSize(
        layout, fontDesc, entries.map(e => e.label), slotWidth - LABEL_GAP, AXIS_FONT_SIZE
    );
    fontDesc.set_absolute_size(axisFontSize * Pango.SCALE);
    layout.set_font_description(fontDesc);

    for (let i = 0; i < barCount; i++) {
        const centerX = SIDE_PADDING + (i + 0.5) * slotWidth;
        const opacity = i === barCount - 1 ? 0.9 : 0.65;
        layout.set_text(entries[i].label, -1);
        const [textW] = layout.get_pixel_size();
        const textX = Math.max(0, Math.min(width - textW, centerX - textW / 2));
        cr.setSourceRGBA(textColor.red, textColor.green, textColor.blue, textColor.alpha * opacity);
        cr.moveTo(Math.round(textX), Math.round(baselineY + 6));
        PangoCairo.show_layout(cr, layout);
    }

    const valueLabels = entries.map(e => e.value > 0 ? formatBarValue(e.value) : '');
    const valueFontSize = fitFontSize(
        layout, fontDesc, valueLabels.filter(Boolean), slotWidth - LABEL_GAP, VALUE_FONT_SIZE
    );
    fontDesc.set_absolute_size(valueFontSize * Pango.SCALE);
    layout.set_font_description(fontDesc);
    cr.setSourceRGBA(textColor.red, textColor.green, textColor.blue, textColor.alpha * 0.9);

    let nextLeft = Infinity;
    for (let i = barCount - 1; i >= 0; i--) {
        if (!valueLabels[i])
            continue;

        const centerX = SIDE_PADDING + (i + 0.5) * slotWidth;
        layout.set_text(valueLabels[i], -1);
        const [textW, textH] = layout.get_pixel_size();
        const textX = Math.max(0, Math.min(width - textW, centerX - textW / 2));

        if (textX + textW + LABEL_GAP > nextLeft)
            continue;

        cr.moveTo(Math.round(textX), Math.round(barTops[i] - textH - 4));
        PangoCairo.show_layout(cr, layout);
        nextLeft = textX;
    }
}

/**
 *
 * @param {any} cr
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @param {number} radius
 */
function fillRoundedTopRect(cr, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height);
    cr.newSubPath();
    cr.moveTo(x, y + height);
    cr.lineTo(x, y + r);
    cr.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI);
    cr.lineTo(x + width - r, y);
    cr.arc(x + width - r, y + r, r, 1.5 * Math.PI, 2 * Math.PI);
    cr.lineTo(x + width, y + height);
    cr.closePath();
    cr.fill();
}

/**
 *
 * @param {Pango.Layout} layout
 * @param {Pango.FontDescription} fontDesc
 * @param {string[]} texts
 * @param {number} maxWidth
 * @param {number} maxSize
 */
function fitFontSize(layout, fontDesc, texts, maxWidth, maxSize) {
    let size = maxSize;
    while (size > MIN_FONT_SIZE) {
        fontDesc.set_absolute_size(size * Pango.SCALE);
        layout.set_font_description(fontDesc);
        const widest = Math.max(0, ...texts.map(text => {
            layout.set_text(text, -1);
            return layout.get_pixel_size()[0];
        }));
        if (widest <= maxWidth)
            return size;
        size -= 1;
    }
    return MIN_FONT_SIZE;
}

/**
 *
 * @param {{label: string, totalMinutes: number}[]} entries
 */
function toChartData(entries) {
    return entries.map(e => ({
        label: e.label,
        value: e.totalMinutes,
    }));
}

/**
 *
 * @param {number} count
 */
function formatDays(count) {
    return `${count} ${count === 1 ? 'day' : 'days'}`;
}

/**
 *
 * @param {number} totalMinutes
 */
function formatTotalDuration(totalMinutes) {
    if (totalMinutes < 60)
        return `${totalMinutes} min`;
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
}

/**
 *
 * @param {number} minutes
 */
function formatBarValue(minutes) {
    if (minutes < 60)
        return `${minutes}m`;
    const hours = Math.round((minutes / 60) * 10) / 10;
    return `${hours}h`;
}
