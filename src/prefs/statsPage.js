import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

/**
 *
 * @param {import('../statsTracker.js').StatsTracker} statsTracker
 */
export function createStatsPage(statsTracker) {
    const page = new Adw.PreferencesPage({
        title: 'Statistics',
        icon_name: 'pomodoro-statistics-symbolic',
    });

    // Summary from StatsTracker
    const summaryGroup = new Adw.PreferencesGroup({
        title: 'Summary',
    });
    page.add(summaryGroup);

    const allTime = statsTracker.getAllTimeStats();
    const efficiency = statsTracker.getEfficiency('all-time');
    const days = count => `${count} ${count === 1 ? 'day' : 'days'}`;

    summaryGroup.add(infoRow('Total Sessions', `${allTime.totalSessions}`));
    summaryGroup.add(infoRow('Total Hours', `${allTime.totalHours}h`));
    summaryGroup.add(infoRow('Current Streak', days(allTime.currentStreak)));
    summaryGroup.add(infoRow('Best Streak', days(allTime.bestStreak)));
    summaryGroup.add(infoRow('Efficiency Score', `${efficiency}`));

    // Task stats from StatsTracker
    const taskStatsGroup = new Adw.PreferencesGroup({
        title: 'Task Statistics',
    });
    page.add(taskStatsGroup);

    const taskStats = statsTracker.getTaskCompletionStats();

    taskStatsGroup.add(infoRow('Tasks Completed', `${taskStats.totalCompleted}`));
    taskStatsGroup.add(infoRow('Avg Difficulty', `${taskStats.avgDifficulty}`));
    taskStatsGroup.add(infoRow('Avg Pomodoros/Task', `${taskStats.avgPomodoros}`));

    // Charts from StatsTracker
    const toChartData = entries => entries.map(e => ({
        label: e.label,
        value: e.totalMinutes,
    }));

    addChart(page, 'Last 7 Days', toChartData(statsTracker.getWeekStats()));
    addChart(page, 'Last 4 Weeks', toChartData(statsTracker.getMonthStats()));
    addChart(page, 'Last 12 Months', toChartData(statsTracker.getYearStats()));

    return page;
}

/**
 *
 * @param {string} title
 * @param {string} value
 */
function infoRow(title, value) {
    const row = new Adw.ActionRow({title});
    row.add_suffix(new Gtk.Label({
        label: value,
        css_classes: ['dim-label'],
    }));
    return row;
}

/**
 *
 * @param {Adw.PreferencesPage} page
 * @param {string} title
 * @param {{label: string, value: number}[]} chartData
 */
function addChart(page, title, chartData) {
    const group = new Adw.PreferencesGroup({title});
    page.add(group);

    const maxVal = Math.max(...chartData.map(d => d.value), 1);

    const drawArea = new Gtk.DrawingArea();
    drawArea.set_content_width(380);
    drawArea.set_content_height(160);
    drawArea.set_draw_func((area, cr, width, height) => {
        const barCount = chartData.length;
        const padding = 30;
        const chartW = width - padding * 2;
        const chartH = height - padding - 20;
        const barW = chartW / barCount * 0.6;
        const gap = chartW / barCount * 0.4;

        // Bars
        cr.setSourceRGBA(0.35, 0.65, 0.85, 0.85);
        for (let i = 0; i < barCount; i++) {
            const barH = (chartData[i].value / maxVal) * chartH;
            const x = padding + i * (barW + gap) + gap / 2;
            const y = height - padding - barH;
            cr.rectangle(x, y, barW, barH);
            cr.fill();
        }

        // Labels
        const {red, green, blue} = area.get_color();
        cr.setSourceRGBA(red, green, blue, 0.6);
        cr.setFontSize(10);
        for (let i = 0; i < barCount; i++) {
            const x = padding + i * (barW + gap) + gap / 2;
            cr.moveTo(x, height - 5);
            cr.showText(chartData[i].label);
        }

        // Value labels on bars
        cr.setSourceRGBA(red, green, blue, 0.9);
        cr.setFontSize(9);
        for (let i = 0; i < barCount; i++) {
            if (chartData[i].value > 0) {
                const barH = (chartData[i].value / maxVal) * chartH;
                const x = padding + i * (barW + gap) + gap / 2;
                const y = height - padding - barH - 4;
                cr.moveTo(x, y);
                cr.showText(`${chartData[i].value}m`);
            }
        }
    });

    const actionRow = new Adw.ActionRow({activatable: false});
    actionRow.set_child(drawArea);
    group.add(actionRow);
}
