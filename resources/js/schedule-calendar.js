import { Calendar } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin, { Draggable } from '@fullcalendar/interaction';
import Swal from 'sweetalert2';

window.FullCalendarBundle = {
    Calendar,
    dayGridPlugin,
    timeGridPlugin,
    interactionPlugin,
    Draggable,
    Swal,
};

window.initEmployeeScheduleCalendar = function (config) {
    const calendarEl = document.getElementById(config.elementId);
    if (!calendarEl) return;

    // Check if an existing calendar instance is attached to avoid duplicate event listeners & duplicate toast notifications
    const instanceKey = `calendarInstance_${config.elementId}`;
    if (window[instanceKey] && typeof window[instanceKey].destroy === 'function') {
        window[instanceKey].destroy();
        window[instanceKey] = null;
    }
    if (calendarEl._fcDraggableInstance && typeof calendarEl._fcDraggableInstance.destroy === 'function') {
        calendarEl._fcDraggableInstance.destroy();
        calendarEl._fcDraggableInstance = null;
    }
    if (calendarEl._fcAppDraggableInstance && typeof calendarEl._fcAppDraggableInstance.destroy === 'function') {
        calendarEl._fcAppDraggableInstance.destroy();
        calendarEl._fcAppDraggableInstance = null;
    }

    const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') 
        || config.csrfToken 
        || '';

    const employeeId = config.employeeId;
    const canEdit = config.canEdit !== undefined ? config.canEdit : true;

    const applicationTypes = Array.isArray(config.applicationTypes) && config.applicationTypes.length > 0
        ? [...config.applicationTypes]
        : [
            { key: 'official_time', label: 'Official Time', print_label: 'Official Time ( OT )', badge: 'OT', color: '#0f766e', border_color: '#115e59' },
            { key: 'official_business', label: 'Official Business', print_label: 'Official Business ( OB )', badge: 'OB', color: '#1d4ed8', border_color: '#1e40af' },
            { key: 'vacation_leave', label: 'Vacation Leave', print_label: 'Leave (Vacation Leave)', badge: 'VL', color: '#7c3aed', border_color: '#6d28d9' },
            { key: 'sick_leave', label: 'Sick Leave', print_label: 'Leave (Sick Leave)', badge: 'SL', color: '#be123c', border_color: '#9f1239' },
            { key: 'forced_leave', label: 'Forced Leave', print_label: 'Leave (Forced Leave)', badge: 'FL', color: '#b45309', border_color: '#92400e' },
            { key: 'special_privilege_leave', label: 'Special Privilege Leave', print_label: 'Leave (Special Privilege Leave)', badge: 'SPL', color: '#a21caf', border_color: '#86198f' },
            { key: 'cto', label: 'Compensatory Time Off', print_label: 'Compensatory Time Off ( C T O )', badge: 'CTO', color: '#0369a1', border_color: '#075985' },
            { key: 'custom', label: 'Other / Custom', print_label: '', badge: 'CUSTOM', color: '#475569', border_color: '#334155' },
        ];

    const storeApplicationUrl = config.storeApplicationUrl || config.storeUrl.replace('/store', '/applications/store');
    const updateApplicationDropResizeUrl = config.updateApplicationDropResizeUrl || config.updateDropResizeUrl.replace('/update-drop-resize', '/applications/update-drop-resize');
    const updateApplicationUrl = config.updateApplicationUrl || config.updateUrl.replace('/update/', '/applications/update/');
    const destroyApplicationUrl = config.destroyApplicationUrl || config.destroyUrl.replace('/destroy/', '/applications/destroy/');

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    // Load dynamic shift presets from configuration or scrape from external palette in DOM
    let shiftPresets = Array.isArray(config.shiftPresets) ? [...config.shiftPresets] : [];
    if (shiftPresets.length === 0 && config.externalPaletteId) {
        const paletteContainer = document.getElementById(config.externalPaletteId);
        if (paletteContainer) {
            paletteContainer.querySelectorAll('.fc-shift-item').forEach((item, idx) => {
                shiftPresets.push({
                    id: idx + 1,
                    name: item.getAttribute('data-title') || 'Preset ' + (idx + 1),
                    first_in: item.getAttribute('data-first-in') || '08:00:00',
                    first_out: item.getAttribute('data-first-out') || null,
                    second_in: item.getAttribute('data-second-in') || null,
                    second_out: item.getAttribute('data-second-out') || '16:00:00',
                    is_shifting: item.getAttribute('data-shifting') === '1',
                    color: item.getAttribute('data-color') || '#0ea5e9',
                    border_color: item.getAttribute('data-border') || '#0284c7',
                });
            });
        }
    }

    // Toast alert helper using SweetAlert2
    const Toast = Swal.mixin({
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true,
        didOpen: (toast) => {
            toast.addEventListener('mouseenter', Swal.stopTimer);
            toast.addEventListener('mouseleave', Swal.resumeTimer);
        }
    });

    // Track active drag target day highlighting
    let currentHoveredCell = null;
    function setHighlightCell(cell) {
        if (currentHoveredCell === cell) return;
        if (currentHoveredCell) {
            currentHoveredCell.classList.remove('fc-drag-target-day');
        }
        currentHoveredCell = cell;
        if (currentHoveredCell) {
            currentHoveredCell.classList.add('fc-drag-target-day');
        }
    }
    function clearHighlightCell() {
        if (currentHoveredCell) {
            currentHoveredCell.classList.remove('fc-drag-target-day');
            currentHoveredCell = null;
        }
    }

    // Pointer move listener while dragging to highlight target landing day
    let isDraggingItem = false;
    document.addEventListener('pointermove', function (e) {
        if (!isDraggingItem) return;
        const elem = document.elementFromPoint(e.clientX, e.clientY);
        if (!elem) {
            clearHighlightCell();
            return;
        }
        const cell = elem.closest('.fc-daygrid-day, .fc-timegrid-col, .fc-timegrid-slot');
        if (cell && calendarEl.contains(cell)) {
            setHighlightCell(cell);
        } else {
            clearHighlightCell();
        }
    });

    document.addEventListener('pointerup', function () {
        if (isDraggingItem) {
            isDraggingItem = false;
            clearHighlightCell();
        }
    });

    // Initialize external draggable elements (Shifts + Day Applications)
    const externalContainerEl = config.externalPaletteId ? document.getElementById(config.externalPaletteId) : null;
    const appPaletteEl = config.applicationPaletteId ? document.getElementById(config.applicationPaletteId) : null;

    function buildExternalEventData(eventEl) {
        if (eventEl.classList.contains('fc-app-item') || eventEl.getAttribute('data-event-kind') === 'application') {
            return {
                title: eventEl.getAttribute('data-title') || 'Application',
                allDay: true,
                backgroundColor: eventEl.getAttribute('data-color') || '#7c3aed',
                borderColor: eventEl.getAttribute('data-border') || '#6d28d9',
                textColor: '#ffffff',
                classNames: ['fc-event-application'],
                extendedProps: {
                    event_kind: 'application',
                    application_type: eventEl.getAttribute('data-app-type') || 'official_time',
                    badge: eventEl.getAttribute('data-badge') || 'APP',
                }
            };
        }

        return {
            title: eventEl.getAttribute('data-title') || 'Shift',
            duration: eventEl.getAttribute('data-duration') || '08:00',
            backgroundColor: eventEl.getAttribute('data-color') || '#0ea5e9',
            borderColor: eventEl.getAttribute('data-border') || '#0284c7',
            textColor: '#ffffff',
            extendedProps: {
                event_kind: 'shift',
                is_shifting: eventEl.getAttribute('data-shifting') === '1',
                first_in: eventEl.getAttribute('data-first-in') || '08:00:00',
                first_out: eventEl.getAttribute('data-first-out') || null,
                second_in: eventEl.getAttribute('data-second-in') || null,
                second_out: eventEl.getAttribute('data-second-out') || '16:00:00',
            }
        };
    }

    if (canEdit && (externalContainerEl || appPaletteEl)) {
        // Prefer a shared always-visible ancestor card so tabbed (x-show) palettes share one Draggable instance
        const sharedCard = externalContainerEl ? externalContainerEl.closest('.zcmc-calendar-card') : null;
        const useSharedContainer = Boolean(sharedCard && (!appPaletteEl || sharedCard.contains(appPaletteEl)));

        if (useSharedContainer) {
            sharedCard.addEventListener('pointerdown', function (e) {
                if (e.target.closest('.fc-shift-item, .fc-app-item')) {
                    isDraggingItem = true;
                }
            });

            calendarEl._fcDraggableInstance = new Draggable(sharedCard, {
                itemSelector: '.fc-shift-item, .fc-app-item',
                appendTo: document.body,
                minDistance: 0,
                eventData: buildExternalEventData,
            });
        } else {
            if (externalContainerEl) {
                externalContainerEl.addEventListener('pointerdown', function (e) {
                    if (e.target.closest('.fc-shift-item')) {
                        isDraggingItem = true;
                    }
                });

                calendarEl._fcDraggableInstance = new Draggable(externalContainerEl, {
                    itemSelector: '.fc-shift-item',
                    appendTo: document.body,
                    minDistance: 0,
                    eventData: buildExternalEventData,
                });
            }

            if (appPaletteEl) {
                appPaletteEl.addEventListener('pointerdown', function (e) {
                    if (e.target.closest('.fc-app-item')) {
                        isDraggingItem = true;
                    }
                });

                calendarEl._fcAppDraggableInstance = new Draggable(appPaletteEl, {
                    itemSelector: '.fc-app-item',
                    appendTo: document.body,
                    minDistance: 0,
                    eventData: buildExternalEventData,
                });
            }
        }
    }

    // Helper to format local date without UTC timezone shift (e.g., YYYY-MM-DD)
    function formatLocalDate(date) {
        if (!date) return '';
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    // Helper to format local time HH:mm:ss
    function formatLocalTime(date) {
        if (!date) return '00:00:00';
        const hours = String(date.getHours()).padStart(2, '0');
        const minutes = String(date.getMinutes()).padStart(2, '0');
        const seconds = String(date.getSeconds()).padStart(2, '0');
        return `${hours}:${minutes}:${seconds}`;
    }

    // Helper to convert "HH:mm[:ss]" to "h:mm A"
    function formatTimeStr(timeStr) {
        if (!timeStr) return '';
        const parts = timeStr.split(':');
        let h = parseInt(parts[0], 10);
        const m = parts[1] || '00';
        const ampm = h >= 12 ? 'PM' : 'AM';
        h = h % 12;
        if (h === 0) h = 12;
        const hStr = h < 10 ? '0' + h : String(h);
        return `${hStr}:${m} ${ampm}`;
    }

    // Drop from external shift presets
    let lastDroppedDateStr = null;

    // Helper to prompt and clear schedules
    function triggerClearAllSchedules() {
        if (!canEdit) return;

        const currentView = calendar.view;
        const viewTitle = currentView ? currentView.title : 'Visible Period';
        const viewStart = currentView ? formatLocalDate(currentView.activeStart) : null;
        const viewEnd = currentView ? formatLocalDate(new Date(currentView.activeEnd.getTime() - 24 * 3600 * 1000)) : null;

        Swal.fire({
            title: 'Clear Duty Schedules',
            html: `
                <div style="text-align: left; font-size: 0.9rem;" class="space-y-3">
                    <p class="text-slate-600 dark:text-slate-300">
                        Choose the scope of schedules you want to permanently remove:
                    </p>
                    <div style="display:flex; flex-direction:column; gap:10px; margin-top:8px;">
                        <label style="display:flex; align-items:flex-start; gap:8px; padding:10px; border:1px solid #e2e8f0; border-radius:8px; cursor:pointer;">
                            <input type="radio" name="clear-scope" value="period" checked style="margin-top:2px;">
                            <div>
                                <strong style="display:block; color:#0f172a;">Visible View Only (${viewTitle})</strong>
                                <span style="font-size:0.8rem; color:#64748b;">Deletes schedules within this view range (${viewStart} to ${viewEnd}).</span>
                            </div>
                        </label>
                        <label style="display:flex; align-items:flex-start; gap:8px; padding:10px; border:1px solid #fecaca; background-color:#fff1f2; border-radius:8px; cursor:pointer;">
                            <input type="radio" name="clear-scope" value="all" style="margin-top:2px;">
                            <div>
                                <strong style="display:block; color:#991b1b;">Entire Schedule History (All Dates)</strong>
                                <span style="font-size:0.8rem; color:#b91c1c;">Permanently deletes ALL duty schedules plotted for this staff member.</span>
                            </div>
                        </label>
                        <label style="display:flex; align-items:center; gap:8px; padding:8px 10px; border:1px dashed #c4b5fd; background-color:#f5f3ff; border-radius:8px; cursor:pointer; margin-top:2px;">
                            <input id="swal-clear-include-apps" type="checkbox" style="width:16px; height:16px; accent-color:#7c3aed;">
                            <span style="font-size:0.82rem; color:#4c1d95;"><strong>Also clear marked Day Applications</strong> in this scope</span>
                        </label>
                    </div>
                </div>
            `,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Yes, Clear Schedules',
            cancelButtonText: 'Cancel',
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#64748b',
        }).then((result) => {
            if (!result.isConfirmed) return;

            const selectedScope = document.querySelector('input[name="clear-scope"]:checked')?.value || 'period';
            const includeApplications = document.getElementById('swal-clear-include-apps')?.checked ?? false;
            const clearUrl = config.clearAllUrl || (config.storeUrl.replace('/store', '/clear-all'));

            const payload = {
                employee_id: employeeId,
                include_applications: includeApplications,
            };

            if (selectedScope === 'period' && viewStart && viewEnd) {
                payload.start = viewStart;
                payload.end = viewEnd;
            }

            fetch(clearUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'X-CSRF-TOKEN': csrfToken,
                    'X-Requested-With': 'XMLHttpRequest',
                },
                body: JSON.stringify(payload),
            })
            .then(res => res.json())
            .then(res => {
                if (res.success) {
                    Toast.fire({ icon: 'success', title: res.message || 'Schedules cleared successfully.' });
                    calendar.refetchEvents();
                } else {
                    Toast.fire({ icon: 'error', title: res.error || 'Failed to clear schedules.' });
                }
            })
            .catch(err => {
                console.error(err);
                Toast.fire({ icon: 'error', title: 'Network error while clearing schedules.' });
            });
        });
    }

    const calendar = new Calendar(calendarEl, {
        plugins: [dayGridPlugin, timeGridPlugin, interactionPlugin],
        initialView: 'dayGridMonth',
        customButtons: {
            clearAllBtn: {
                text: 'Clear All',
                hint: 'Remove all plotted schedules',
                click: function () {
                    triggerClearAllSchedules();
                }
            }
        },
        headerToolbar: {
            left: 'prev,next today clearAllBtn',
            center: 'title',
            right: 'dayGridMonth,timeGridWeek,timeGridDay'
        },
        height: 'auto',
        aspectRatio: 1.5,
        editable: canEdit,
        droppable: canEdit,
        selectable: canEdit,
        selectMirror: true,
        dayMaxEvents: 6,
        eventOrder: 'first_in,start,title',
        nowIndicator: true,
        eventDisplay: 'block',
        eventDurationEditable: canEdit,
        eventStartEditable: canEdit,
        eventResizableFromStart: true,
        snapDuration: '00:15:00',
        slotDuration: '00:30:00',
        eventContent: function (arg) {
            const event = arg.event;
            const ext = event.extendedProps || {};
            const title = (event.title || '').trim();

            const container = document.createElement('div');
            container.className = 'fc-event-custom-content flex items-center justify-center gap-1 w-full overflow-hidden text-xs font-semibold px-1 py-0.5';

            if (ext.event_kind === 'application') {
                const badgeSpan = document.createElement('span');
                badgeSpan.style.cssText = 'font-size:9px; font-family:monospace; padding:0 4px; border-radius:3px; background:rgba(0,0,0,0.28); flex-shrink:0; letter-spacing:0.02em;';
                badgeSpan.textContent = ext.badge || 'APP';
                container.appendChild(badgeSpan);
            }

            const titleSpan = document.createElement('span');
            titleSpan.className = 'fc-event-custom-title truncate';
            titleSpan.textContent = title;
            container.appendChild(titleSpan);

            return { domNodes: [container] };
        },

        eventDragStart: function () {
            isDraggingItem = true;
        },
        eventDragStop: function () {
            isDraggingItem = false;
            clearHighlightCell();
        },
        eventResizeStart: function () {
            isDraggingItem = true;
        },
        eventResizeStop: function () {
            isDraggingItem = false;
            clearHighlightCell();
        },

        // Fetch events from backend API
        events: function (fetchInfo, successCallback, failureCallback) {
            const url = new URL(config.eventsUrl, window.location.origin);
            url.searchParams.append('employee_id', employeeId);
            url.searchParams.append('start', fetchInfo.startStr);
            url.searchParams.append('end', fetchInfo.endStr);

            fetch(url.toString(), {
                headers: {
                    'Accept': 'application/json',
                    'X-Requested-With': 'XMLHttpRequest'
                }
            })
            .then(res => {
                if (!res.ok) throw new Error('Failed to fetch events');
                return res.json();
            })
            .then(data => {
                successCallback(data);
            })
            .catch(err => {
                console.error(err);
                Toast.fire({ icon: 'error', title: 'Could not load duty schedules.' });
                failureCallback(err);
            });
        },

        // Drop from external shift presets
        drop: function (info) {
            isDraggingItem = false;
            clearHighlightCell();
            // info.dateStr gives exact date string (e.g. "2026-10-14")
            lastDroppedDateStr = info.dateStr ? info.dateStr.split('T')[0] : formatLocalDate(info.date);
        },

        eventReceive: function (info) {
            if (!canEdit) return;

            const ext = info.event.extendedProps || {};
            // Prefer the exact drop dateStr if available, otherwise local date
            const dtrDate = lastDroppedDateStr || formatLocalDate(info.event.start);
            lastDroppedDateStr = null;

            // Handle Day Application drop
            if (ext.event_kind === 'application') {
                const appType = ext.application_type || 'official_time';

                const submitApplication = (customLabel = null) => {
                    fetch(storeApplicationUrl, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Accept': 'application/json',
                            'X-CSRF-TOKEN': csrfToken,
                            'X-Requested-With': 'XMLHttpRequest',
                        },
                        body: JSON.stringify({
                            employee_id: employeeId,
                            dtr_date: dtrDate,
                            application_type: appType,
                            custom_label: customLabel,
                        }),
                    })
                    .then(async r => {
                        const res = await r.json().catch(() => ({}));
                        if (r.ok && res.success) {
                            info.event.remove();
                            Toast.fire({ icon: 'success', title: `Application marked for ${dtrDate}` });
                            calendar.refetchEvents();
                        } else {
                            info.revert();
                            Swal.fire({
                                icon: 'warning',
                                title: 'Could Not Mark Application',
                                text: res.error || res.message || 'Failed to mark day application.',
                                confirmButtonColor: '#7c3aed',
                            });
                        }
                    })
                    .catch(err => {
                        console.error(err);
                        info.revert();
                        Toast.fire({ icon: 'error', title: 'Network error occurred.' });
                    });
                };

                if (appType === 'custom') {
                    Swal.fire({
                        title: `Custom Application (${dtrDate})`,
                        input: 'text',
                        inputLabel: 'Label to display on printed DTR (when no punches exist)',
                        inputPlaceholder: 'e.g., Maternity Leave, Seminar, Training',
                        inputAttributes: { maxlength: 60 },
                        showCancelButton: true,
                        confirmButtonText: 'Mark Day',
                        confirmButtonColor: '#7c3aed',
                        cancelButtonColor: '#64748b',
                        inputValidator: (value) => {
                            if (!value || !value.trim()) {
                                return 'Please enter an application label.';
                            }
                        }
                    }).then((result) => {
                        if (result.isConfirmed) {
                            submitApplication(result.value.trim());
                        } else {
                            info.revert();
                        }
                    });
                } else {
                    submitApplication(null);
                }
                return;
            }

            // Calculate formatted time
            const firstIn = ext.first_in || '08:00:00';
            const secondOut = ext.second_out || '16:00:00';

            const payload = {
                employee_id: employeeId,
                dtr_date: dtrDate,
                is_shifting: ext.is_shifting ? 1 : 0,
                first_in: firstIn,
                first_out: ext.first_out || null,
                second_in: ext.second_in || null,
                second_out: secondOut,
            };

            fetch(config.storeUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'X-CSRF-TOKEN': csrfToken,
                    'X-Requested-With': 'XMLHttpRequest',
                },
                body: JSON.stringify(payload),
            })
            .then(async r => {
                const res = await r.json().catch(() => ({}));
                if (r.ok && res.success) {
                    info.event.remove();
                    Toast.fire({ icon: 'success', title: 'Shift plotted for ' + dtrDate });
                    calendar.refetchEvents();
                } else {
                    info.revert();
                    Swal.fire({
                        icon: 'warning',
                        title: 'Schedule Conflict',
                        text: res.error || res.message || 'Cannot plot schedule: Conflict with existing shift.',
                        confirmButtonColor: '#2563eb',
                    });
                }
            })
            .catch(err => {
                console.error(err);
                info.revert();
                Toast.fire({ icon: 'error', title: 'Network error occurred.' });
            });
        },

        // Drag to move across days or time slots
        eventDrop: function (info) {
            if (!canEdit) return;

            const event = info.event;
            const ext = event.extendedProps || {};
            const scheduleId = ext.schedule_id || event.id;
            const scheduleIds = ext.schedule_ids || [scheduleId];
            const startDate = event.start;
            const endDate = event.end;

            // Format destination start date YYYY-MM-DD locally to prevent UTC date shift
            const dtrDate = formatLocalDate(startDate);

            // Shift times preserved from extendedProps (prevent 00:00:00 midnight wipe in dayGridMonth)
            const firstIn = ext.first_in || '08:00:00';
            const secondOut = ext.second_out || '16:00:00';

            // Calculate inclusive destination end date if the event is a multi-day span
            let endDateStr = null;
            if (endDate) {
                const endCalDate = new Date(endDate.getTime());
                // In FullCalendar dayGrid, endDate is exclusive midnight of next day
                if (endCalDate.getHours() === 0 && endCalDate.getMinutes() === 0) {
                    endCalDate.setDate(endCalDate.getDate() - 1);
                }
                const formattedInclusiveEnd = formatLocalDate(endCalDate);
                if (formattedInclusiveEnd > dtrDate) {
                    endDateStr = formattedInclusiveEnd;
                }
            }

            if (ext.event_kind === 'application') {
                const appId = ext.application_id;
                const appIds = ext.application_ids || [appId];

                fetch(updateApplicationDropResizeUrl, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'X-CSRF-TOKEN': csrfToken,
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                    body: JSON.stringify({
                        id: appId,
                        application_ids: appIds,
                        employee_id: employeeId,
                        dtr_date: dtrDate,
                        end_date: endDateStr,
                    }),
                })
                .then(async r => {
                    const res = await r.json().catch(() => ({}));
                    if (r.ok && res.success) {
                        const msg = endDateStr
                            ? `Application moved to ${dtrDate} - ${endDateStr}.`
                            : `Application moved to ${dtrDate}.`;
                        Toast.fire({ icon: 'success', title: msg });
                        calendar.refetchEvents();
                    } else {
                        info.revert();
                        Toast.fire({ icon: 'error', title: res.error || 'Could not move application.' });
                    }
                })
                .catch(err => {
                    console.error(err);
                    info.revert();
                    Toast.fire({ icon: 'error', title: 'Network error while moving application.' });
                });
                return;
            }

            fetch(config.updateDropResizeUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'X-CSRF-TOKEN': csrfToken,
                    'X-Requested-With': 'XMLHttpRequest',
                },
                body: JSON.stringify({
                    id: scheduleId,
                    schedule_ids: scheduleIds,
                    employee_id: employeeId,
                    dtr_date: dtrDate,
                    end_date: endDateStr,
                    first_in: firstIn,
                    second_out: secondOut,
                }),
            })
            .then(async r => {
                const res = await r.json().catch(() => ({}));
                if (r.ok && res.success) {
                    const msg = endDateStr 
                        ? `Schedule moved to ${dtrDate} - ${endDateStr}.`
                        : `Schedule moved to ${dtrDate}.`;
                    Toast.fire({ icon: 'success', title: msg });
                    calendar.refetchEvents();
                } else {
                    info.revert();
                    Swal.fire({
                        icon: 'warning',
                        title: 'Schedule Conflict',
                        text: res.error || res.message || 'Cannot move schedule: Conflict with existing shift.',
                        confirmButtonColor: '#2563eb',
                    });
                }
            })
            .catch(err => {
                console.error(err);
                info.revert();
                Toast.fire({ icon: 'error', title: 'Network error while moving schedule.' });
            });
        },

        // Extend or shorten shift duration / replicate across days
        eventResize: function (info) {
            if (!canEdit) return;

            const event = info.event;
            const ext = event.extendedProps || {};
            const scheduleId = ext.schedule_id || event.id;
            const startDate = event.start;
            const endDate = event.end;

            const dtrDate = formatLocalDate(startDate);
            const firstIn = ext.first_in || formatLocalTime(startDate);
            const secondOut = ext.second_out || (endDate ? formatLocalTime(endDate) : '16:00:00');

            // Calculate inclusive end date when extending across multiple calendar days
            let endDateStr = null;
            if (endDate) {
                // In FullCalendar dayGrid, endDate is exclusive midnight of the next day.
                // If dragged to day 8, endDate is 2026-10-09T00:00:00.
                const endCalDate = new Date(endDate.getTime());
                if (endCalDate.getHours() === 0 && endCalDate.getMinutes() === 0) {
                    endCalDate.setDate(endCalDate.getDate() - 1);
                }
                const formattedInclusiveEnd = formatLocalDate(endCalDate);
                if (formattedInclusiveEnd > dtrDate) {
                    endDateStr = formattedInclusiveEnd;
                }
            }

            if (ext.event_kind === 'application') {
                const appId = ext.application_id;
                const appIds = ext.application_ids || [appId];

                fetch(updateApplicationDropResizeUrl, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'X-CSRF-TOKEN': csrfToken,
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                    body: JSON.stringify({
                        id: appId,
                        application_ids: appIds,
                        employee_id: employeeId,
                        dtr_date: dtrDate,
                        end_date: endDateStr,
                    }),
                })
                .then(async r => {
                    const res = await r.json().catch(() => ({}));
                    if (r.ok && res.success) {
                        const msg = endDateStr
                            ? `Application extended from ${dtrDate} to ${endDateStr}.`
                            : `Application updated for ${dtrDate}.`;
                        Toast.fire({ icon: 'success', title: msg });
                        calendar.refetchEvents();
                    } else {
                        info.revert();
                        Toast.fire({ icon: 'error', title: res.error || 'Could not resize application.' });
                    }
                })
                .catch(err => {
                    console.error(err);
                    info.revert();
                    Toast.fire({ icon: 'error', title: 'Network error.' });
                });
                return;
            }

            fetch(config.updateDropResizeUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'X-CSRF-TOKEN': csrfToken,
                    'X-Requested-With': 'XMLHttpRequest',
                },
                body: JSON.stringify({
                    id: scheduleId,
                    schedule_ids: ext.schedule_ids || [scheduleId],
                    employee_id: employeeId,
                    dtr_date: dtrDate,
                    end_date: endDateStr,
                    first_in: firstIn,
                    second_out: secondOut,
                }),
            })
            .then(async r => {
                const res = await r.json().catch(() => ({}));
                if (r.ok && res.success) {
                    const msg = endDateStr 
                        ? `Shift extended from ${dtrDate} to ${endDateStr}.`
                        : `Shift duration updated for ${dtrDate}.`;
                    Toast.fire({ icon: 'success', title: msg });
                    calendar.refetchEvents();
                } else {
                    info.revert();
                    Swal.fire({
                        icon: 'warning',
                        title: 'Schedule Conflict',
                        text: res.error || res.message || 'Cannot resize schedule: Conflict with existing shift.',
                        confirmButtonColor: '#2563eb',
                    });
                }
            })
            .catch(err => {
                console.error(err);
                info.revert();
                Toast.fire({ icon: 'error', title: 'Network error.' });
            });
        },

        // Click on an event to inspect / edit / delete
        eventClick: function (info) {
            const ext = info.event.extendedProps || {};
            const scheduleId = ext.schedule_id || info.event.id;
            const startDateStr = ext.dtr_date || info.event.startStr.split('T')[0];
            const endDateStr = ext.end_date || startDateStr;
            const isMultiDay = endDateStr && endDateStr > startDateStr;

            // Generate list of all individual dates covered by this shift
            const dateList = [];
            let curr = new Date(startDateStr + 'T00:00:00');
            const endLimit = new Date(endDateStr + 'T00:00:00');
            while (curr <= endLimit) {
                dateList.push(formatLocalDate(curr));
                curr.setDate(curr.getDate() + 1);
            }

            // Determine which specific day of the bar was clicked
            let clickedDateStr = startDateStr;
            if (info.jsEvent && info.jsEvent.clientX) {
                const elements = document.elementsFromPoint(info.jsEvent.clientX, info.jsEvent.clientY);
                for (const el of elements) {
                    const dayCell = el.closest('[data-date]');
                    if (dayCell && dayCell.getAttribute('data-date')) {
                        const cellDate = dayCell.getAttribute('data-date');
                        if (dateList.includes(cellDate)) {
                            clickedDateStr = cellDate;
                            break;
                        }
                    }
                }
            }

            // Branch: Manage Day Application modal
            if (ext.event_kind === 'application') {
                const appId = ext.application_id;
                const appIds = ext.application_ids || [appId];
                const currentType = ext.application_type || 'official_time';
                const currentCustom = ext.custom_label || '';

                if (!canEdit) {
                    Swal.fire({
                        title: info.event.title,
                        html: `
                            <div class="text-left space-y-2 text-sm">
                                <p><strong>Date Span:</strong> ${startDateStr}${isMultiDay ? ' to ' + endDateStr : ''}</p>
                                <p><strong>Selected Day:</strong> ${clickedDateStr}</p>
                                <p><strong>DTR Print Label:</strong> ${escapeHtml(ext.print_label || info.event.title)}</p>
                            </div>
                        `,
                        icon: 'info',
                        confirmButtonText: 'Close',
                        confirmButtonColor: '#7c3aed',
                    });
                    return;
                }

                const appTypeOptionsHtml = applicationTypes.map(t => {
                    const selected = t.key === currentType ? 'selected' : '';
                    const suffix = t.print_label ? ` — prints "${t.print_label}"` : '';
                    return `<option value="${t.key}" ${selected}>${escapeHtml(t.label)}${escapeHtml(suffix)}</option>`;
                }).join('');

                let appDateHtml = '';
                if (isMultiDay) {
                    const optionsHtml = dateList.map(d => `<option value="${d}" ${d === clickedDateStr ? 'selected' : ''}>Day ${d.split('-')[2]} (${d})</option>`).join('');
                    appDateHtml = `
                        <div style="background-color:#f5f3ff; border:1px solid #ddd6fe; border-radius:6px; padding:8px 10px; margin-bottom:10px; font-size:0.82rem; color:#5b21b6;">
                            <strong>Continuous Span:</strong> ${startDateStr} to ${endDateStr}<br>
                            Edit or remove a single day, or apply to the entire span.
                        </div>
                        <div>
                            <label style="display:block; font-weight:600; margin-bottom:4px; font-size:0.85rem;">Target Date in Span</label>
                            <select id="swal-app-date" class="swal2-select" style="width:100%; margin:0; font-size:0.9rem;">
                                ${optionsHtml}
                            </select>
                        </div>
                        <div style="margin-top:10px; padding:8px 10px; background-color:#f8fafc; border:1px solid #e2e8f0; border-radius:6px;">
                            <span style="display:block; font-weight:600; font-size:0.82rem; margin-bottom:4px; color:#475569;">Action Scope:</span>
                            <div style="display:flex; flex-direction:column; gap:6px; font-size:0.82rem;">
                                <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
                                    <input type="radio" name="swal-app-scope" value="single" checked style="width:16px; height:16px;">
                                    <span><strong>Selected Day Only</strong></span>
                                </label>
                                <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
                                    <input type="radio" name="swal-app-scope" value="all_span" style="width:16px; height:16px;">
                                    <span style="color:#7c3aed;"><strong>All Days in Span</strong> (${startDateStr} to ${endDateStr})</span>
                                </label>
                            </div>
                        </div>
                    `;
                } else {
                    appDateHtml = `
                        <div>
                            <label style="display:block; font-weight:600; margin-bottom:4px;">Date</label>
                            <input id="swal-app-date" type="date" value="${clickedDateStr}" class="swal2-input" style="width:100%; margin:0;">
                        </div>
                    `;
                }

                let capturedAppDate = clickedDateStr;
                let capturedAppScope = 'single';

                Swal.fire({
                    title: 'Manage Day Application',
                    html: `
                        <div style="text-align: left; font-size: 0.9rem;" class="space-y-3">
                            ${appDateHtml}
                            <div style="margin-top:10px;">
                                <label style="display:block; font-weight:600; margin-bottom:4px;">Application Type</label>
                                <select id="swal-app-type" class="swal2-select" style="width:100%; margin:0; font-size:0.9rem;">
                                    ${appTypeOptionsHtml}
                                </select>
                            </div>
                            <div id="swal-app-custom-wrap" style="display:${currentType === 'custom' ? 'block' : 'none'}; margin-top:10px;">
                                <label style="display:block; font-weight:600; margin-bottom:4px;">Custom Print Label</label>
                                <input id="swal-app-custom" type="text" maxlength="60" value="${escapeHtml(currentCustom)}" placeholder="e.g., Maternity Leave, Seminar" class="swal2-input" style="width:100%; margin:0;">
                            </div>
                            <div style="margin-top:10px; font-size:0.78rem; color:#64748b;">
                                Prints on DTR only when no biometric punches exist for this day.
                            </div>
                        </div>
                    `,
                    showCancelButton: true,
                    showDenyButton: true,
                    confirmButtonText: 'Save Changes',
                    denyButtonText: isMultiDay ? 'Remove Selected Day' : 'Remove Application',
                    cancelButtonText: 'Cancel',
                    confirmButtonColor: '#7c3aed',
                    denyButtonColor: '#ef4444',
                    cancelButtonColor: '#64748b',
                    didOpen: () => {
                        const dateEl = document.getElementById('swal-app-date');
                        if (dateEl) {
                            dateEl.addEventListener('change', () => {
                                capturedAppDate = dateEl.value;
                            });
                        }
                        const typeSel = document.getElementById('swal-app-type');
                        const customWrap = document.getElementById('swal-app-custom-wrap');
                        if (typeSel && customWrap) {
                            typeSel.addEventListener('change', () => {
                                customWrap.style.display = typeSel.value === 'custom' ? 'block' : 'none';
                            });
                        }
                        document.querySelectorAll('input[name="swal-app-scope"]').forEach(r => {
                            r.addEventListener('change', () => {
                                capturedAppScope = r.value;
                                const denyBtn = Swal.getDenyButton();
                                if (denyBtn) {
                                    denyBtn.innerText = r.value === 'all_span' ? 'Remove All in Span' : 'Remove Selected Day';
                                }
                            });
                        });
                    },
                    preDeny: () => {
                        const dateEl = document.getElementById('swal-app-date');
                        if (dateEl && dateEl.value) capturedAppDate = dateEl.value;
                        const checked = document.querySelector('input[name="swal-app-scope"]:checked');
                        if (checked) capturedAppScope = checked.value;
                        return true;
                    },
                    preConfirm: () => {
                        const date = document.getElementById('swal-app-date')?.value || clickedDateStr;
                        const appType = document.getElementById('swal-app-type')?.value;
                        const customLabel = (document.getElementById('swal-app-custom')?.value || '').trim();
                        const checked = document.querySelector('input[name="swal-app-scope"]:checked');
                        const scope = checked ? checked.value : 'single';

                        if (!date || !appType) {
                            Swal.showValidationMessage('Date and Application Type are required.');
                            return false;
                        }
                        if (appType === 'custom' && !customLabel) {
                            Swal.showValidationMessage('Please enter a custom print label.');
                            return false;
                        }

                        return {
                            dtr_date: date,
                            application_type: appType,
                            custom_label: appType === 'custom' ? customLabel : null,
                            apply_scope: scope,
                        };
                    }
                }).then((result) => {
                    if (result.isConfirmed) {
                        const data = result.value;
                        const url = updateApplicationUrl.replace(':id', appId);

                        fetch(url, {
                            method: 'PUT',
                            headers: {
                                'Content-Type': 'application/json',
                                'Accept': 'application/json',
                                'X-CSRF-TOKEN': csrfToken,
                                'X-Requested-With': 'XMLHttpRequest',
                            },
                            body: JSON.stringify({
                                employee_id: employeeId,
                                dtr_date: data.dtr_date,
                                application_type: data.application_type,
                                custom_label: data.custom_label,
                                apply_scope: data.apply_scope,
                                application_ids: appIds,
                            }),
                        })
                        .then(r => r.json())
                        .then(res => {
                            if (res.success) {
                                Toast.fire({ icon: 'success', title: res.message || 'Day application updated.' });
                                calendar.refetchEvents();
                            } else {
                                Toast.fire({ icon: 'error', title: res.error || 'Failed to update application.' });
                            }
                        })
                        .catch(err => {
                            console.error(err);
                            Toast.fire({ icon: 'error', title: 'Network error.' });
                        });
                    } else if (result.isDenied) {
                        const targetDate = capturedAppDate || clickedDateStr || startDateStr;
                        const safeId = appId || 0;
                        const delUrl = capturedAppScope === 'all_span'
                            ? `${destroyApplicationUrl.replace(':id', safeId)}?employee_id=${employeeId}&start=${startDateStr}&end=${endDateStr}`
                            : `${destroyApplicationUrl.replace(':id', safeId)}?employee_id=${employeeId}&dtr_date=${targetDate}`;

                        fetch(delUrl, {
                            method: 'DELETE',
                            headers: {
                                'Accept': 'application/json',
                                'X-CSRF-TOKEN': csrfToken,
                                'X-Requested-With': 'XMLHttpRequest',
                            },
                        })
                        .then(r => r.json())
                        .then(res => {
                            if (res.success) {
                                Toast.fire({ icon: 'success', title: res.message || 'Day application removed.' });
                                calendar.refetchEvents();
                            } else {
                                Toast.fire({ icon: 'error', title: res.error || 'Delete failed.' });
                                calendar.refetchEvents();
                            }
                        })
                        .catch(err => {
                            console.error(err);
                            Toast.fire({ icon: 'error', title: 'Failed to remove day application.' });
                            calendar.refetchEvents();
                        });
                    }
                });

                return;
            }

            const isShifting = ext.is_shifting ? '1' : '0';
            const firstIn = (ext.first_in || '08:00:00').substring(0, 5);
            const secondOut = (ext.second_out || '17:00:00').substring(0, 5);

            if (!canEdit) {
                Swal.fire({
                    title: info.event.title,
                    html: `
                        <div class="text-left space-y-2 text-sm">
                            <p><strong>Date Span:</strong> ${startDateStr}${isMultiDay ? ' to ' + endDateStr : ''}</p>
                            <p><strong>Selected Day:</strong> ${clickedDateStr}</p>
                            <p><strong>Type:</strong> ${ext.is_shifting ? 'Shifting Duty' : 'Office Hours'}</p>
                            <p><strong>Time In:</strong> ${ext.first_in || '--'}</p>
                            <p><strong>Time Out:</strong> ${ext.second_out || '--'}</p>
                        </div>
                    `,
                    icon: 'info',
                    confirmButtonText: 'Close',
                    confirmButtonColor: '#3b82f6',
                });
                return;
            }

            // Build Date Selection (Dropdown for multi-day, or date input)
            let dateSelectionHtml = '';
            if (isMultiDay) {
                const optionsHtml = dateList.map(d => `<option value="${d}" ${d === clickedDateStr ? 'selected' : ''}>Day ${d.split('-')[2]} (${d})</option>`).join('');
                dateSelectionHtml = `
                    <div style="background-color:#f0fdf4; border:1px solid #bbf7d0; border-radius:6px; padding:8px 10px; margin-bottom:12px; font-size:0.82rem; color:#166534;">
                        <strong>Continuous Span:</strong> ${startDateStr} to ${endDateStr}<br>
                        Select a target date to cut/update, or choose to remove the entire span.
                    </div>
                    <div>
                        <label style="display:block; font-weight:600; margin-bottom:4px; font-size:0.85rem;">Target Date in Span</label>
                        <select id="swal-date" class="swal2-select" style="width:100%; margin:0; font-size:0.9rem;">
                            ${optionsHtml}
                        </select>
                    </div>
                    <div style="margin-top:10px; padding:8px 10px; background-color:#f8fafc; border:1px solid #e2e8f0; border-radius:6px;">
                        <span style="display:block; font-weight:600; font-size:0.82rem; margin-bottom:4px; color:#475569;">Deletion Action:</span>
                        <div style="display:flex; flex-direction:column; gap:6px; font-size:0.82rem;">
                            <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
                                <input type="radio" name="swal-delete-scope" value="single" checked style="width:16px; height:16px;">
                                <span><strong>Cut / Remove Selected Day Only</strong> (creates a gap)</span>
                            </label>
                            <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
                                <input type="radio" name="swal-delete-scope" value="all_span" style="width:16px; height:16px;">
                                <span style="color:#dc2626;"><strong>Remove All in Span</strong> (${startDateStr} to ${endDateStr})</span>
                            </label>
                        </div>
                    </div>
                `;
            } else {
                dateSelectionHtml = `
                    <div>
                        <label style="display:block; font-weight:600; margin-bottom:4px;">Date</label>
                        <input id="swal-date" type="date" value="${clickedDateStr}" class="swal2-input" style="width:100%; margin:0;">
                    </div>
                `;
            }

            // Variables to capture input values before modal closes
            let capturedTargetDate = clickedDateStr;
            let capturedDeleteScope = 'single';

            Swal.fire({
                title: 'Manage Shift',
                html: `
                    <div style="text-align: left; font-size: 0.9rem;" class="space-y-3">
                        ${dateSelectionHtml}
                        <div style="margin-top:10px;">
                            <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
                                <input id="swal-shifting" type="checkbox" ${ext.is_shifting ? 'checked' : ''} style="width:18px; height:18px;">
                                <span style="font-weight:600;">Is Shifting Shift</span>
                            </label>
                        </div>
                        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px; margin-top:10px;">
                            <div>
                                <label style="display:block; font-weight:600; margin-bottom:4px;">Shift In</label>
                                <input id="swal-in" type="time" value="${firstIn}" class="swal2-input" style="width:100%; margin:0;">
                            </div>
                            <div>
                                <label style="display:block; font-weight:600; margin-bottom:4px;">Shift Out</label>
                                <input id="swal-out" type="time" value="${secondOut}" class="swal2-input" style="width:100%; margin:0;">
                            </div>
                        </div>
                    </div>
                `,
                showCancelButton: true,
                showDenyButton: true,
                confirmButtonText: 'Save Changes',
                denyButtonText: isMultiDay ? 'Delete Selected' : 'Delete Shift',
                cancelButtonText: 'Cancel',
                confirmButtonColor: '#2563eb',
                denyButtonColor: '#ef4444',
                cancelButtonColor: '#64748b',
                didOpen: () => {
                    const dateEl = document.getElementById('swal-date');
                    if (dateEl) {
                        dateEl.addEventListener('change', () => {
                            capturedTargetDate = dateEl.value;
                        });
                    }
                    const radioEls = document.querySelectorAll('input[name="swal-delete-scope"]');
                    radioEls.forEach(r => {
                        r.addEventListener('change', () => {
                            capturedDeleteScope = r.value;
                            const denyBtn = Swal.getDenyButton();
                            if (denyBtn) {
                                denyBtn.innerText = r.value === 'all_span' ? 'Remove All in Span' : 'Cut / Remove Selected Day';
                            }
                        });
                    });
                },
                preDeny: () => {
                    const dateEl = document.getElementById('swal-date');
                    if (dateEl && dateEl.value) {
                        capturedTargetDate = dateEl.value;
                    }
                    const checkedRadio = document.querySelector('input[name="swal-delete-scope"]:checked');
                    if (checkedRadio) {
                        capturedDeleteScope = checkedRadio.value;
                    }
                    return true;
                },
                preConfirm: () => {
                    const date = document.getElementById('swal-date')?.value || clickedDateStr;
                    const shifting = document.getElementById('swal-shifting').checked;
                    const inTime = document.getElementById('swal-in').value;
                    const outTime = document.getElementById('swal-out').value;

                    if (!date || !inTime || !outTime) {
                        Swal.showValidationMessage('Date, Time In, and Time Out are required');
                        return false;
                    }
                    return {
                        dtr_date: date,
                        is_shifting: shifting ? 1 : 0,
                        first_in: inTime + ':00',
                        second_out: outTime + ':00',
                    };
                }
            }).then((result) => {
                if (result.isConfirmed) {
                    const data = result.value;
                    const updateUrl = config.updateUrl.replace(':id', scheduleId);

                    fetch(updateUrl, {
                        method: 'PUT',
                        headers: {
                            'Content-Type': 'application/json',
                            'Accept': 'application/json',
                            'X-CSRF-TOKEN': csrfToken,
                            'X-Requested-With': 'XMLHttpRequest',
                        },
                        body: JSON.stringify({
                            employee_id: employeeId,
                            dtr_date: data.dtr_date,
                            is_shifting: data.is_shifting,
                            first_in: data.first_in,
                            second_out: data.second_out,
                            first_out: null,
                            second_in: null,
                        }),
                    })
                    .then(r => r.json())
                    .then(res => {
                        if (res.success) {
                            Toast.fire({ icon: 'success', title: 'Shift updated successfully.' });
                            calendar.refetchEvents();
                        } else {
                            Toast.fire({ icon: 'error', title: res.error || 'Failed to update shift.' });
                        }
                    });
                } else if (result.isDenied) {
                    const dateInputVal = document.getElementById('swal-date')?.value;
                    const targetDate = dateInputVal || capturedTargetDate || clickedDateStr || startDateStr;

                    // If single day shift, remove event optimistically for instant visual feedback
                    if (!isMultiDay) {
                        try {
                            info.event.remove();
                        } catch (e) {
                            console.warn('Could not remove event optimistically:', e);
                        }
                    }

                    // Check if deleting the entire span or just single target date
                    if (capturedDeleteScope === 'all_span') {
                        // Optimistically remove multi-day event if whole span is deleted
                        try {
                            info.event.remove();
                        } catch (e) {}

                        // Clear all days in this span
                        const clearUrl = config.clearAllUrl || (config.storeUrl.replace('/store', '/clear-all'));
                        fetch(clearUrl, {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                'Accept': 'application/json',
                                'X-CSRF-TOKEN': csrfToken,
                                'X-Requested-With': 'XMLHttpRequest',
                            },
                            body: JSON.stringify({
                                employee_id: employeeId,
                                start: startDateStr,
                                end: endDateStr,
                            }),
                        })
                        .then(r => r.json())
                        .then(res => {
                            if (res.success) {
                                Toast.fire({ icon: 'success', title: `All shifts from ${startDateStr} to ${endDateStr} removed.` });
                                calendar.refetchEvents();
                            } else {
                                Toast.fire({ icon: 'error', title: res.error || 'Delete failed.' });
                                calendar.refetchEvents();
                            }
                        })
                        .catch(err => {
                            console.error(err);
                            Toast.fire({ icon: 'error', title: 'Failed to delete schedule span.' });
                            calendar.refetchEvents();
                        });
                    } else {
                        // Delete specific target date (creates clean cut in continuous bar or removes 24h/single day)
                        const safeScheduleId = scheduleId || 0;
                        const deleteUrl = config.destroyUrl.replace(':id', safeScheduleId) + '?employee_id=' + employeeId + '&dtr_date=' + targetDate;
                        
                        fetch(deleteUrl, {
                            method: 'DELETE',
                            headers: {
                                'Accept': 'application/json',
                                'X-CSRF-TOKEN': csrfToken,
                                'X-Requested-With': 'XMLHttpRequest',
                            }
                        })
                        .then(r => r.json())
                        .then(res => {
                            if (res.success) {
                                Toast.fire({ icon: 'success', title: `Schedule on ${targetDate} deleted.` });
                                calendar.refetchEvents();
                            } else {
                                Toast.fire({ icon: 'error', title: res.error || 'Delete failed.' });
                                calendar.refetchEvents();
                            }
                        })
                        .catch(err => {
                            console.error(err);
                            Toast.fire({ icon: 'error', title: 'Failed to delete schedule.' });
                            calendar.refetchEvents();
                        });
                    }
                }
            });
        },

        // Click or drag across multiple dates to plot shifts
        select: function (info) {
            if (!canEdit) return;

            const startDate = info.startStr.split('T')[0];
            // info.end is exclusive in FullCalendar, convert to inclusive end
            const inclusiveEndDate = new Date(info.end.getTime());
            inclusiveEndDate.setDate(inclusiveEndDate.getDate() - 1);
            const endDate = formatLocalDate(inclusiveEndDate);

            const isMultiDay = endDate > startDate;
            const dateRangeLabel = isMultiDay ? `${startDate} to ${endDate}` : startDate;
            const promptTitle = isMultiDay 
                ? `Plot on ${startDate} to ${endDate}` 
                : `Plot on ${startDate}`;

            let presetOptionsHtml = '';
            if (shiftPresets.length > 0) {
                presetOptionsHtml = shiftPresets.map((p, idx) => {
                    const inStr = formatTimeStr(p.first_in);
                    const outStr = formatTimeStr(p.second_out);
                    const hoursStr = p.total_hours ? ` [${p.total_hours}h]` : '';
                    const timeRange = `${inStr} - ${outStr}`;
                    const label = (p.name && !p.name.includes(timeRange))
                        ? `${p.name} (${timeRange})${hoursStr}`
                        : `${p.name || timeRange}${hoursStr}`;
                    return `<option value="${idx}" ${idx === 0 ? 'selected' : ''}>${label}</option>`;
                }).join('');
            } else {
                presetOptionsHtml = `
                    <option value="22:00:00|06:00:00|1" selected>Night Shift (10:00 PM - 06:00 AM)</option>
                    <option value="06:00:00|14:00:00|1">Morning Shift (06:00 AM - 02:00 PM)</option>
                    <option value="14:00:00|22:00:00|1">Afternoon Shift (02:00 PM - 10:00 PM)</option>
                    <option value="08:00:00|17:00:00|0">Regular Office Hours (08:00 AM - 05:00 PM)</option>
                    <option value="08:00:00|16:00:00|1">Day Shift (08:00 AM - 04:00 PM)</option>
                `;
            }
            presetOptionsHtml += `<option value="custom">Custom Hours...</option>`;

            const appTypeOptionsHtml = applicationTypes.map((t, idx) => {
                const suffix = t.print_label ? ` — prints "${t.print_label}"` : '';
                return `<option value="${t.key}" ${idx === 0 ? 'selected' : ''}>${escapeHtml(t.label)}${escapeHtml(suffix)}</option>`;
            }).join('');

            const initialFirstIn = (shiftPresets[0]?.first_in || '08:00:00').substring(0, 5);
            const initialSecondOut = (shiftPresets[0]?.second_out || '16:00:00').substring(0, 5);

            Swal.fire({
                title: promptTitle,
                html: `
                    <div style="text-align: left; font-size: 0.9rem;" class="space-y-3">
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; padding:4px; background:#f1f5f9; border-radius:8px; margin-bottom:12px;">
                            <button type="button" id="swal-mode-shift" style="padding:7px 10px; border-radius:6px; font-weight:700; font-size:0.82rem; border:none; cursor:pointer; background:#2563eb; color:#ffffff;">
                                Duty Shift
                            </button>
                            <button type="button" id="swal-mode-app" style="padding:7px 10px; border-radius:6px; font-weight:700; font-size:0.82rem; border:none; cursor:pointer; background:transparent; color:#475569;">
                                Day Application (DTR Print)
                            </button>
                        </div>

                        <div id="swal-shift-panel">
                            <div style="display:flex; flex-direction:column; gap:6px;">
                                <label style="font-weight:600;">Shift Preset</label>
                                <select id="swal-quick-shift" class="swal2-select" style="width:100%; margin:0;">
                                    ${presetOptionsHtml}
                                </select>
                            </div>
                            <div id="swal-custom-times" style="display:none; grid-template-columns:1fr 1fr; gap:10px; margin-top:10px;">
                                <div>
                                    <label style="display:block; font-weight:600; margin-bottom:4px;">Time In</label>
                                    <input id="swal-new-in" type="time" value="${initialFirstIn}" class="swal2-input" style="width:100%; margin:0;">
                                </div>
                                <div>
                                    <label style="display:block; font-weight:600; margin-bottom:4px;">Time Out</label>
                                    <input id="swal-new-out" type="time" value="${initialSecondOut}" class="swal2-input" style="width:100%; margin:0;">
                                </div>
                            </div>
                            <div style="margin-top:12px; padding:8px 10px; background-color:#f8fafc; border:1px solid #e2e8f0; border-radius:6px;">
                                <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:0.85rem; color:#334155;">
                                    <input id="swal-replace-existing" type="checkbox" checked style="width:16px; height:16px; accent-color:#2563eb;">
                                    <span><strong>Replace existing shift(s)</strong> on selected date(s)</span>
                                </label>
                            </div>
                        </div>

                        <div id="swal-app-panel" style="display:none;">
                            <div style="display:flex; flex-direction:column; gap:6px;">
                                <label style="font-weight:600;">Application Type</label>
                                <select id="swal-quick-app" class="swal2-select" style="width:100%; margin:0; font-size:0.9rem;">
                                    ${appTypeOptionsHtml}
                                </select>
                            </div>
                            <div id="swal-quick-app-custom-wrap" style="display:none; margin-top:10px;">
                                <label style="display:block; font-weight:600; margin-bottom:4px;">Custom Print Label</label>
                                <input id="swal-quick-app-custom" type="text" maxlength="60" placeholder="e.g., Maternity Leave, Seminar, Training" class="swal2-input" style="width:100%; margin:0;">
                            </div>
                            <div style="margin-top:10px; padding:8px 10px; background-color:#f5f3ff; border:1px solid #ddd6fe; border-radius:6px; font-size:0.8rem; color:#5b21b6;">
                                <strong>DTR Printing Only:</strong> Prints this label instead of <em>DAY OFF</em> or <em>ABSENT</em> on ${dateRangeLabel} when no biometric punches exist. Your plotted shifts are kept untouched.
                            </div>
                        </div>
                    </div>
                `,
                didOpen: () => {
                    let activeMode = 'shift';
                    const shiftBtn = document.getElementById('swal-mode-shift');
                    const appBtn = document.getElementById('swal-mode-app');
                    const shiftPanel = document.getElementById('swal-shift-panel');
                    const appPanel = document.getElementById('swal-app-panel');

                    const setMode = (mode) => {
                        activeMode = mode;
                        const confirmBtn = Swal.getConfirmButton();
                        if (mode === 'shift') {
                            shiftPanel.style.display = 'block';
                            appPanel.style.display = 'none';
                            shiftBtn.style.background = '#2563eb';
                            shiftBtn.style.color = '#ffffff';
                            appBtn.style.background = 'transparent';
                            appBtn.style.color = '#475569';
                            if (confirmBtn) {
                                confirmBtn.innerText = 'Plot Shift';
                                confirmBtn.style.backgroundColor = '#2563eb';
                            }
                        } else {
                            shiftPanel.style.display = 'none';
                            appPanel.style.display = 'block';
                            appBtn.style.background = '#7c3aed';
                            appBtn.style.color = '#ffffff';
                            shiftBtn.style.background = 'transparent';
                            shiftBtn.style.color = '#475569';
                            if (confirmBtn) {
                                confirmBtn.innerText = 'Mark Application';
                                confirmBtn.style.backgroundColor = '#7c3aed';
                            }
                        }
                        shiftPanel.dataset.activeMode = activeMode;
                    };

                    shiftBtn.addEventListener('click', () => setMode('shift'));
                    appBtn.addEventListener('click', () => setMode('application'));
                    setMode('shift');

                    const sel = document.getElementById('swal-quick-shift');
                    const customDiv = document.getElementById('swal-custom-times');
                    const inInput = document.getElementById('swal-new-in');
                    const outInput = document.getElementById('swal-new-out');

                    sel.addEventListener('change', () => {
                        const val = sel.value;
                        if (val === 'custom') {
                            customDiv.style.display = 'grid';
                        } else {
                            customDiv.style.display = 'none';
                            if (shiftPresets[val]) {
                                const p = shiftPresets[val];
                                inInput.value = (p.first_in || '08:00:00').substring(0, 5);
                                outInput.value = (p.second_out || '16:00:00').substring(0, 5);
                            }
                        }
                    });

                    const appSel = document.getElementById('swal-quick-app');
                    const appCustomWrap = document.getElementById('swal-quick-app-custom-wrap');
                    appSel.addEventListener('change', () => {
                        appCustomWrap.style.display = appSel.value === 'custom' ? 'block' : 'none';
                    });
                },
                showCancelButton: true,
                confirmButtonText: 'Plot Shift',
                cancelButtonText: 'Cancel',
                confirmButtonColor: '#2563eb',
                cancelButtonColor: '#64748b',
                preConfirm: () => {
                    const mode = document.getElementById('swal-shift-panel')?.dataset.activeMode || 'shift';

                    if (mode === 'application') {
                        const appType = document.getElementById('swal-quick-app')?.value;
                        const customLabel = (document.getElementById('swal-quick-app-custom')?.value || '').trim();
                        if (!appType) {
                            Swal.showValidationMessage('Please select an application type.');
                            return false;
                        }
                        if (appType === 'custom' && !customLabel) {
                            Swal.showValidationMessage('Please enter a custom print label.');
                            return false;
                        }
                        return {
                            _mode: 'application',
                            employee_id: employeeId,
                            dtr_date: startDate,
                            end_date: isMultiDay ? endDate : null,
                            application_type: appType,
                            custom_label: appType === 'custom' ? customLabel : null,
                        };
                    }

                    const sel = document.getElementById('swal-quick-shift').value;
                    const replaceExisting = document.getElementById('swal-replace-existing')?.checked ?? true;
                    let firstIn = '08:00:00';
                    let secondOut = '16:00:00';
                    let firstOut = null;
                    let secondIn = null;
                    let isShifting = 1;

                    if (sel === 'custom') {
                        const inVal = document.getElementById('swal-new-in').value;
                        const outVal = document.getElementById('swal-new-out').value;
                        if (!inVal || !outVal) {
                            Swal.showValidationMessage('Please provide both Time In and Time Out');
                            return false;
                        }
                        firstIn = inVal.length === 5 ? inVal + ':00' : inVal;
                        secondOut = outVal.length === 5 ? outVal + ':00' : outVal;
                        isShifting = 1;
                    } else if (shiftPresets[sel]) {
                        const p = shiftPresets[sel];
                        firstIn = p.first_in || '08:00:00';
                        secondOut = p.second_out || '16:00:00';
                        firstOut = p.first_out || null;
                        secondIn = p.second_in || null;
                        isShifting = p.is_shifting ? 1 : 0;
                    } else {
                        const parts = sel.split('|');
                        firstIn = parts[0] || '08:00:00';
                        secondOut = parts[1] || '16:00:00';
                        isShifting = parseInt(parts[2] ?? '1', 10);
                        firstOut = isShifting ? null : '12:00:00';
                        secondIn = isShifting ? null : '13:00:00';
                    }

                    return {
                        _mode: 'shift',
                        employee_id: employeeId,
                        dtr_date: startDate,
                        end_date: isMultiDay ? endDate : null,
                        is_shifting: isShifting,
                        first_in: firstIn,
                        second_out: secondOut,
                        first_out: firstOut,
                        second_in: secondIn,
                        replace_existing: replaceExisting ? 1 : 0,
                    };
                }
            }).then((result) => {
                calendar.unselect();
                if (result.isConfirmed) {
                    const isAppMode = result.value?._mode === 'application';
                    const targetUrl = isAppMode ? storeApplicationUrl : config.storeUrl;

                    fetch(targetUrl, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Accept': 'application/json',
                            'X-CSRF-TOKEN': csrfToken,
                            'X-Requested-With': 'XMLHttpRequest',
                        },
                        body: JSON.stringify(result.value),
                    })
                    .then(async r => {
                        const res = await r.json().catch(() => ({}));
                        if (r.ok && res.success) {
                            const okTitle = isAppMode
                                ? (isMultiDay ? `Application marked from ${startDate} to ${endDate}` : `Application marked for ${startDate}`)
                                : (isMultiDay ? `Shifts plotted from ${startDate} to ${endDate}` : `Shift plotted for ${startDate}`);
                            Toast.fire({
                                icon: 'success',
                                title: okTitle
                            });
                            calendar.refetchEvents();
                        } else {
                            Swal.fire({
                                icon: 'warning',
                                title: isAppMode ? 'Could Not Mark Application' : 'Could Not Plot Shift',
                                text: res.error || res.message || 'Failed to save.',
                                confirmButtonColor: isAppMode ? '#7c3aed' : '#2563eb',
                            });
                        }
                    })
                    .catch(err => {
                        console.error(err);
                        Swal.fire({
                            icon: 'error',
                            title: 'Network Error',
                            text: 'Failed to communicate with server.',
                            confirmButtonColor: '#ef4444',
                        });
                    });
                }
            });
        }
    });

    calendar.render();
    window[`calendarInstance_${config.elementId}`] = calendar;
    return calendar;
};
