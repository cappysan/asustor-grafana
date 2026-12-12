/* Copyright (c) 2026 Cappysan. All rights reserved. */

Ext.define('AS.ARC.apps.grafana.core', {
    extend: 'Ext.util.Observable',

    apiUrl: AS.ARC.util.getUserAppsPath() + 'cappysan-grafana/' + 'grafana.cgi',

    constructor: function (config) {
        Ext.apply(this, config);
        this.callParent();
        this.init(config);
    },

    init: function () {
        var fn = this;

        fn.win = fn.desktop.createWindow({
            app:       fn.app,
            id:        fn.id,
            itemId:    fn.id,
            title:     '<div class="as-header" style="background-image:url(' + AS.ARC.util.fixDc('/apps/cappysan-grafana/images/icon-app-task.png') + ');background-position:50%;background-repeat:no-repeat;"></div><div class="as-header-text">Grafana</div>',

            width:     700,
            height:    500,
            minWidth:  700,
            minHeight: 500,
            resizable: true,
            border:    false,
            layout:    'fit',
            items:     [{ xtype: 'panel', itemId: 'cardPanel', border: false, layout: 'fit' }],
            listeners: {
                afterrender: function (win) {
                    win.header.items.items[1].hide();
                    fn.load(0);
                },
                // Changes not applied: ask before closing
                beforeclose: function (win) {
                    if (fn._closeConfirmed || !fn.tabChanged(fn.settingsTabIndex())) { return true; }
                    fn.confirmLeave(function () { fn._closeConfirmed = true; win.close(); });
                    return false;
                },
                close: function () {
                    fn.stopStatus();
                }
            }
        });
    },

    ajax: function (params, success) {
        var fn = this;
        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: params.act, tab: params.tab || '' }),
            method: 'post',
            params: params.data || {},
            success: success,
            failure: function (json) {
                fn.win.el.unmask();
                fn.showError(json);
            }
        });
    },

    // The error message of the CGI, or else the ADM message of the error code
    showError: function (json) {
        var fn = this;
        if (json && json.error_msg) {
            AS.ARC.msgWindow.show({
                parentWin: fn.win,
                title:     _S('COMMON', 'WARNING'),
                width:     500,
                height:    200,
                iconType:  'warn',
                asItems:   [{ xtype: 'displayfield', value: Ext.String.htmlEncode(json.error_msg) }],
                fbar:      [{ text: _S('COMMON', 'OK'), handler: function () { this.up('window').close(); } }]
            });
            return;
        }
        AS.ARC.util.showMsgWindow({ 5000: _S('COMMON', 'SESSION_TIMEOUT') }, json, fn.win);
    },

    load: function (active) {
        var fn        = this,
            cardPanel = fn.win.down('#cardPanel');

        fn.stopStatus();
        fn._editing = false;
        fn.win.el.mask(_S('COMMON', 'LOADING'));

        fn.ajax({ act: 'get', tab: 'general' }, function (json) {
            fn.ajax({ act: 'get', tab: 'configuration' }, function (ini) {
                fn.win.el.unmask();
                cardPanel.removeAll();
                fn._json = json;
                fn._ini  = ini.grafana_ini || '';
                fn.renderSettings(cardPanel, json, active);
                fn.startStatus();
                if (fn._pendingTip) {
                    var tip = fn._pendingTip;
                    fn._pendingTip = null;
                    Ext.defer(function () { fn.showStatusTip(tip); }, 100);
                }
            });
        });
    },

    // The default value, shown in grey in an empty field. A HTML placeholder, not an
    // emptyText: a field with an emptyText loses a typed value equal to it.
    placeholder: function (value) {
        return {
            afterrender: function (c) {
                if (value && c.inputEl) { c.inputEl.dom.setAttribute('placeholder', value); }
            }
        };
    },

    // Drop-down list of a combobox with an empty first choice, which unsets the setting
    comboTpl: function () {
        return '<tpl for="."><div class="x-boundlist-item">{[values.field2 || "&#160;"]}</div></tpl>';
    },

    /* ── Settings ───────────────────────────────────────────────────────── */
    // Horizontal tabs: General, Configuration. Each tab has its own Apply.
    renderSettings: function (cardPanel, json, active) {
        var fn         = this,
            labelWidth = 160,
            defaults   = json.defaults || {},
            set        = json.set || {};

        var general = {
            title:       _S('GRAFANA', 'TAB_GENERAL'),
            cls:         'as-page-panel app-cappysan-grafana',
            border:      false,
            layout:      'anchor',
            autoScroll:  true,
            defaults:    { anchor: '100%' },
            items: [fn.statusBoxConfig(json.uptime), {
                xtype:    'fieldset',
                title:    _S('GRAFANA', 'SECTION_CONFIGURATION'),
                defaults: { anchor: '100%', msgTarget: AS.ARC.config.msgTarget },
                items: [{
                    xtype:      'combobox',
                    fieldLabel: AS.ARC.util.fontToBold('server.protocol'),
                    labelWidth: labelWidth,
                    itemId:     'cfgProtocol',
                    editable:   false,
                    store:      [['', ''], ['http', 'http'], ['https', 'https']],
                    tpl:        fn.comboTpl(),
                    listeners:  fn.placeholder(defaults.protocol),
                    value:      set.protocol || null
                }, {
                    // host:port, saved as server.http_addr and server.http_port. Empty: unset
                    xtype:      'textfield',
                    fieldLabel: AS.ARC.util.fontToBold(_S('GRAFANA', 'LABEL_LISTEN')),
                    labelWidth: labelWidth,
                    itemId:     'cfgListen',
                    listeners:  fn.placeholder(defaults.listen),
                    value:      set.listen || ''
                }, {
                    xtype:      'textfield',
                    fieldLabel: AS.ARC.util.fontToBold('server.root_url'),
                    labelWidth: labelWidth,
                    itemId:     'cfgRootUrl',
                    listeners:  fn.placeholder(defaults.root_url),
                    value:      set.root_url || ''
                }, {
                    xtype:      'combobox',
                    fieldLabel: AS.ARC.util.fontToBold('auth.anonymous.enabled'),
                    labelWidth: labelWidth,
                    itemId:     'cfgAnonymousEnabled',
                    editable:   false,
                    store:      [['', ''], ['true', 'true'], ['false', 'false']],
                    tpl:        fn.comboTpl(),
                    listeners:  fn.placeholder(defaults.anonymous_enabled),
                    value:      set.anonymous_enabled || null
                }, {
                    xtype:      'checkbox',
                    fieldLabel: AS.ARC.util.fontToBold('users.allow_sign_up'),
                    labelWidth: labelWidth,
                    itemId:     'cfgAllowSignUp',
                    checked:    (set.allow_sign_up || defaults.allow_sign_up) === 'true'
                }]
            }],
            dockedItems: [{
                xtype: 'toolbar',
                dock:  'bottom',
                ui:    'footer',
                items: [
                    { xtype: 'displayfield', itemId: 'statusTip', width: 350, hidden: true, value: '' },
                    { xtype: 'component', flex: 1 },
                    {
                        xtype:   'button',
                        text:    _S('COMMON', 'APPLY'),
                        handler: function () { fn.saveGeneral(); }
                    }
                ]
            }]
        };

        // grafana.ini: read-only, until Edit is clicked
        var configuration = {
            title:  _S('GRAFANA', 'TAB_CONFIGURATION'),
            cls:    'as-page-panel app-cappysan-grafana',
            border: false,
            layout: 'fit',
            items: [{
                xtype:    'textarea',
                itemId:   'grafanaIniEditor',
                cls:      'grafana-ini-editor',
                readOnly: true,
                value:    fn._ini,
                border:   false
            }],
            dockedItems: [{
                xtype: 'toolbar',
                dock:  'bottom',
                ui:    'footer',
                items: [
                    { xtype: 'displayfield', itemId: 'statusTip', width: 350, hidden: true, value: '' },
                    { xtype: 'component', flex: 1 },
                    {
                        xtype:   'button',
                        itemId:  'cfgDefault',
                        text:    _S('GRAFANA', 'BTN_DEFAULT'),
                        handler: function () { fn.defaultConfiguration(); }
                    },
                    {
                        xtype:   'button',
                        itemId:  'cfgEdit',
                        text:    _S('GRAFANA', 'BTN_EDIT'),
                        handler: function () {
                            if (fn._editing) { fn.saveConfiguration(); } else { fn.editConfiguration(); }
                        }
                    }
                ]
            }]
        };

        cardPanel.add({
            xtype:          'tabpanel',
            itemId:         'settingsTabs',
            cls:            'as-tab-panel',
            border:         false,
            minButtonWidth: 90,
            activeTab:      active || 0,
            items:          [general, configuration],
            listeners: {
                // Changes not applied: ask, then load the settings again
                beforetabchange: function (panel, newTab) {
                    var index = fn.settingsTabIndex();
                    if (!fn.tabChanged(index)) {
                        // Editing without change: back to read-only
                        if (index === 1 && fn._editing) { fn.load(panel.items.indexOf(newTab)); return false; }
                        return true;
                    }
                    fn.confirmLeave(function () { fn.load(panel.items.indexOf(newTab)); });
                    return false;
                }
            }
        });
    },

    settingsTabIndex: function () {
        var tabs = (this.win && !this.win.isDestroyed) ? this.win.down('#settingsTabs') : null;
        return tabs ? tabs.items.indexOf(tabs.getActiveTab()) : -1;
    },

    tabChanged: function (index) {
        if (index === 0) { return this.generalChanged(); }
        if (index === 1) { return this.configurationChanged(); }
        return false;
    },

    /* ── General ────────────────────────────────────────────────────────── */
    // Empty values are unset
    generalValues: function () {
        var fn  = this,
            get = function (id) { var c = fn.win.down('#' + id); return c ? c.getValue() : ''; },
            str = function (id) { var v = get(id); return (v === null || v === undefined) ? '' : Ext.String.trim(String(v)); };
        return {
            protocol:          str('cfgProtocol'),
            listen:            str('cfgListen'),
            root_url:          str('cfgRootUrl'),
            anonymous_enabled: str('cfgAnonymousEnabled'),
            allow_sign_up:     get('cfgAllowSignUp') ? 'true' : 'false'
        };
    },

    generalChanged: function () {
        var json     = this._json || {},
            set      = json.set || {},
            defaults = json.defaults || {},
            changed  = false;
        Ext.Object.each(this.generalValues(), function (key, value) {
            // A checkbox has no unset state: unset is its default
            var current = set[key] !== undefined ? String(set[key]) : (key === 'allow_sign_up' ? defaults.allow_sign_up : '');
            if (value !== current) { changed = true; return false; }
        });
        return changed;
    },

    saveGeneral: function () {
        var fn = this;

        if (!fn.generalChanged()) {
            fn.showStatusTip('unchanged');
            return;
        }
        fn.win.el.mask(_S('COMMON', 'APPLYING'));
        fn.ajax({ act: 'set', tab: 'general', data: fn.generalValues() }, function () {
            fn.applied(0);
        });
    },

    // Apply restarts Grafana, which only reads grafana.ini when it starts, then the
    // settings are loaded again
    applied: function (index) {
        var fn = this;

        fn.ajax({ act: 'restart' }, function () {
            fn.win.el.unmask();
            fn._pendingTip = 'applied';
            fn.markRestarting();
            fn.load(index);
        });
    },

    /* ── Configuration ──────────────────────────────────────────────────── */
    configurationChanged: function () {
        var editor = this.win.down('#grafanaIniEditor');
        return !!(this._editing && editor && editor.getValue() !== this._ini);
    },

    // Edit: the text becomes editable, Edit becomes Apply, Default disappears
    editConfiguration: function () {
        var fn     = this,
            editor = fn.win.down('#grafanaIniEditor');

        fn._editing = true;
        editor.setReadOnly(false);
        fn.win.down('#cfgDefault').hide();
        fn.win.down('#cfgEdit').setText(_S('COMMON', 'APPLY'));
        editor.focus();
    },

    saveConfiguration: function () {
        var fn     = this,
            editor = fn.win.down('#grafanaIniEditor');

        if (!fn.configurationChanged()) {
            fn.showStatusTip('unchanged');
            return;
        }
        fn.win.el.mask(_S('COMMON', 'APPLYING'));
        fn.ajax({ act: 'set', tab: 'configuration', data: { grafana_ini: editor.getValue() } }, function () {
            fn.applied(1);
        });
    },

    // Default: after confirmation, grafana.ini is replaced by the default configuration
    defaultConfiguration: function () {
        var fn = this,
            popup;

        popup = Ext.create('AS.ARC.msgWindow', {
            parentWin: fn.win,
            title:     _S('COMMON', 'CONFIRMATION'),
            width:     400,
            height:    200,
            iconType:  'question',
            asItems:   [{ xtype: 'displayfield', value: _S('GRAFANA', 'CONFIRM_DEFAULT') }],
            fbar: [{
                text:    _S('COMMON', 'YES'),
                handler: function () {
                    popup.close();
                    fn.win.el.mask(_S('COMMON', 'APPLYING'));
                    fn.ajax({ act: 'default', tab: 'configuration' }, function () {
                        fn.applied(1);
                    });
                }
            }, {
                text:    _S('COMMON', 'NO'),
                handler: function () { popup.close(); }
            }]
        });
        popup.show();
    },

    /* ── Status tip ─────────────────────────────────────────────────────── */
    // Same field, icons, texts and animation as the ADM applications, cf: AS.ARC.statusTip
    showStatusTip: function (kind) {
        var fn    = this,
            tabs  = (fn.win && !fn.win.isDestroyed) ? fn.win.down('#settingsTabs') : null,
            page  = tabs ? tabs.getActiveTab() : fn.win,
            field = page ? page.down('#statusTip') : null,
            icon, text;

        if (!field || !field.el) { return; }
        if (kind === 'unchanged') {
            icon = '<img style="margin-right:8px;" src="resources/images/icons/' + AS.ARC.util.fixDc('alert.png') + '" alt="" >';
            text = '<span>' + _S('COMMON', 'SETTING_NO_CHANGE') + '</span>';
        } else {
            icon = '<img style="margin-right:8px;" src="resources/images/icons/common_16x16/' + AS.ARC.util.fixDc('common-icon_16X16_status_tip_ok.png') + '" alt="" >';
            text = '<span>' + _S('COMMON', 'APPLY_CHANGE') + '</span>';
        }
        if (fn._tipTimer) { clearTimeout(fn._tipTimer); }
        field.hide();
        field.setValue(icon + ' ' + text);
        field.el.fadeIn({ useDisplay: true });
        field.show();
        fn._tipTimer = setTimeout(function () {
            if (field.el && !field.isDestroyed) { field.el.fadeOut({ useDisplay: false }); }
            fn._tipTimer = null;
        }, 5000);
    },

    // Same confirmation as the ADM applications, cf: AS.ARC.fnTabPanel.onDataConfirm
    confirmLeave: function (onYes) {
        var fn = this,
            popup;

        popup = Ext.create('AS.ARC.msgWindow', {
            parentWin: fn.win,
            title:     _S('COMMON', 'CONFIRMATION'),
            width:     400,
            height:    200,
            iconType:  'question',
            asItems:   [{ xtype: 'displayfield', value: _S('COMMON', 'CONFIRM_SETTING_MODIFY') }],
            fbar: [{
                text:    _S('COMMON', 'YES'),
                handler: function () { popup.close(); onYes(); }
            }, {
                text:    _S('COMMON', 'NO'),
                handler: function () { popup.close(); }
            }]
        });
        popup.show();
    },

    /* ── Uptime ─────────────────────────────────────────────────────────── */
    statusBoxConfig: function (uptime) {
        return {
            xtype:  'box',
            itemId: 'statusBox',
            style:  'margin: 0 0 10px 0;',
            html:   this.statusHtml(uptime)
        };
    },

    isRestarting: function (uptime) {
        var fn  = this,
            now = Date.now();

        if (!fn._restartAt || now >= fn._restartUntil) { return false; }
        // Restart is over once the daemon runs and was started after the click
        if (typeof uptime === 'number' && uptime >= 0 && uptime * 1000 <= (now - fn._restartAt) + 2000) {
            fn._restartAt = null;
            return false;
        }
        return true;
    },

    statusHtml: function (uptime) {
        var label = AS.ARC.util.fontToBold(_S('GRAFANA', 'LABEL_UPTIME')) + ' ';

        if (this.isRestarting(uptime)) {
            return label + '<span style="color:#ef6c00;font-weight:bold;">' + _S('GRAFANA', 'STATUS_RESTARTING') + '</span>';
        }
        if (typeof uptime === 'number' && uptime >= 0) {
            return label + '<span style="color:#2e7d32;font-weight:bold;">' + this.formatDuration(uptime) + '</span>';
        }
        return label + '<span style="color:#c62828;font-weight:bold;">' + _S('GRAFANA', 'STATUS_DOWN') + '</span>';
    },

    formatDuration: function (seconds) {
        var units = [['day', 86400], ['hour', 3600], ['minute', 60]],
            parts = [];

        Ext.each(units, function (u) {
            var n = Math.floor(seconds / u[1]);
            seconds -= n * u[1];
            if (n > 0) { parts.push(n + ' ' + u[0] + (n > 1 ? 's' : '')); }
        });
        if (parts.length === 0) {
            parts.push(seconds + ' second' + (seconds === 1 ? '' : 's'));
        }
        return parts.join(', ');
    },

    markRestarting: function () {
        var fn = this;
        fn._restartAt    = Date.now();
        fn._restartUntil = fn._restartAt + 30000;
        fn.updateStatus(null);
    },

    updateStatus: function (uptime) {
        var fn  = this,
            box = (fn.win && !fn.win.isDestroyed) ? fn.win.down('#statusBox') : null;
        if (box) { box.update(fn.statusHtml(uptime)); }
    },

    startStatus: function () {
        var fn = this;
        fn.stopStatus();
        fn._statusTimer = setInterval(function () { fn.pollStatus(); }, 3000);
    },

    stopStatus: function () {
        var fn = this;
        if (fn._statusTimer) {
            clearInterval(fn._statusTimer);
            fn._statusTimer = null;
        }
    },

    pollStatus: function () {
        var fn = this;

        // Tab changed or window closed
        if (!fn.win || fn.win.isDestroyed || !fn.win.down('#statusBox')) { fn.stopStatus(); return; }

        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'status' }),
            method: 'post',
            success: function (json) { fn.updateStatus(json.uptime); },
            failure: function () {}
        });
    }
});

Ext.define('AS.ARC.apps.grafana.main', {
    extend:     'AS.ARC._appBase',
    appTag:     'cappysan-grafana',
    title:      'Grafana',
    appMaxNum:  1,
    appOpenNum: 0,
    appIsReady: true,
    appWins:    [],

    createWindow: function () {
        var desktop = this.core.getDesktop(),
            app     = this;

        if ((this.appOpenNum === this.appMaxNum) || !this.appIsReady) {
            this.appWins[0].show();
            return;
        }

        this.appIsReady = false;

        var grafana = Ext.create('AS.ARC.apps.grafana.core', {
            app:     this,
            desktop: desktop,
            id:      this.id + '-' + Ext.id()
        });

        grafana.win.on('render', function () {
            app.appOpenNum++;
            app.appIsReady = true;
        });

        grafana.win.on('beforeclose', function () {
            app.appOpenNum--;
            app.appIsReady = true;
            app.appWins.pop();
        });

        grafana.win.show();
        this.appWins.push(grafana.win);
        return grafana.win;
    }
});
