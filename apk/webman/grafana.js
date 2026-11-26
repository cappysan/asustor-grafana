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
            items:     [fn.getMainPanel()],
            listeners: {
                afterrender: function (win) {
                    win.header.items.items[1].hide();
                    fn.navGrid.getSelectionModel().select(0);
                }
            }
        });
    },

    getNavGrid: function () {
        var fn = this;

        fn.navGrid = Ext.create('Ext.grid.Panel', {
            itemId: 'navGrid',
            store: Ext.create('Ext.data.ArrayStore', {
                fields: ['title', 'tabId'],
                data: [
                    [_S('GRAFANA', 'TAB_SETTINGS'),      'settings'],
                    [_S('GRAFANA', 'TAB_CONFIGURATION'), 'configuration'],
                    [_S('GRAFANA', 'TAB_APACHE'),        'apache']
                ]
            }),
            hideHeaders: true,
            height:      '100%',
            border:      false,
            columns: [{
                flex:     1,
                renderer: function (v, metadata, record) {
                    var icons = {
                        settings:      AS.ARC.util.fixDc('/apps/cappysan-grafana/images/icon-fn-settings.png'),
                        configuration: AS.ARC.util.fixDc('/apps/cappysan-grafana/images/icon-fn-configuration.png'),
                        apache:        AS.ARC.util.fixDc('/apps/cappysan-grafana/images/icon-fn-apache.png')
                    };
                    var iconUrl = icons[record.data.tabId] || icons.settings;
                    return '<div class="fn-block">' +
                           '<div class="fn-icon" style="background-image:url(' + iconUrl + ');background-repeat:no-repeat;background-position:center center;background-size:contain;"></div>' +
                           '<div class="fn-title" style="width:130px;opacity:1;">' + record.data.title + '</div>' +
                           '<div class="x-clear"></div>' +
                           '</div>';
                }
            }],
            listeners: {
                selectionchange: function (model, selections) {
                    if (selections.length > 0) {
                        fn.switchTab(selections[0].get('tabId'));
                    }
                }
            }
        });

        return fn.navGrid;
    },

    switchTab: function (tabId) {
        var fn        = this,
            cardPanel = fn.win.down('#cardPanel');

        fn.win.el.mask(_S('COMMON', 'LOADING'));

        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'get', tab: tabId }),
            method: 'post',
            success: function (json) {
                fn.win.el.unmask();
                cardPanel.removeAll();
                if (tabId === 'settings')       { fn.renderSettingsTab(cardPanel, json); }
                if (tabId === 'configuration')  { fn.renderConfigurationTab(cardPanel, json); }
                if (tabId === 'apache')         { fn.renderApacheTab(cardPanel, json); }
            },
            failure: function (json) {
                fn.win.el.unmask();
                AS.ARC.util.showMsgWindow({ 5000: _S('COMMON', 'SESSION_TIMEOUT') }, json, fn.win);
            }
        });
    },

    /* ── Settings tab ───────────────────────────────────────────────────── */
    renderSettingsTab: function (cardPanel, json) {
        var fn         = this,
            labelWidth = 160;

        // URL used when no override is set
        var defaultUrl = (function () {
            var apacheEnabled = json.apache_proxy_enabled === true || json.apache_proxy_enabled === 'true';
            if (apacheEnabled) {
                return 'https://' + (json.apache_fqdn || json.fqdn || json.hostname || 'localhost') + '/';
            }
            // Use the protocol and port from grafana.ini (Grafana defaults: http, 3000)
            var protocol = (json.server_protocol === 'https') ? 'https' : 'http';
            var port     = json.server_http_port || '3000';
            var host     = json.gateway_ip || json.hostname || 'localhost';
            return protocol + '://' + host + ':' + port + '/';
        })();

        cardPanel.add(Ext.create('Ext.panel.Panel', {
            cls:        'as-page-panel app-cappysan-grafana',
            border:     false,
            layout:     'anchor',
            autoScroll: true,
            defaults:   { anchor: '100%' },
            items: [{
                xtype:    'fieldset',
                title:    _S('GRAFANA', 'SECTION_LINK'),
                defaults: { anchor: '100%' },
                items: [{
                    xtype:     'textfield',
                    itemId:    'grafanaLinkOverride',
                    emptyText: _S('GRAFANA', 'LINK_OVERRIDE_HINT'),
                    value:     json.web_url_override || '',
                    listeners: {
                        change: function (field, newVal) {
                            var linkField = fn.win.down('#grafanaLink');
                            if (linkField) {
                                linkField.setValue('<a href="' + (newVal || defaultUrl) + '" target="_blank">' + _S('GRAFANA', 'LINK_OPEN') + '</a>');
                            }
                        }
                    }
                }, {
                    xtype: 'displayfield',
                    value: _S('GRAFANA', 'LINK_OVERRIDE_HELP')
                }, {
                    xtype:  'displayfield',
                    itemId: 'grafanaLink',
                    value:  '<a href="' + (json.web_url_override || defaultUrl) + '" target="_blank">' + _S('GRAFANA', 'LINK_OPEN') + '</a>'
                }]
            }, {
                xtype:    'fieldset',
                title:    _S('GRAFANA', 'SECTION_CONFIGURATION'),
                defaults: { anchor: '100%', msgTarget: AS.ARC.config.msgTarget },
                items: [{
                    xtype:      'combobox',
                    fieldLabel: AS.ARC.util.fontToBold('server.protocol'),
                    labelWidth: labelWidth,
                    itemId:     'cfgServerProtocol',
                    editable:   false,
                    store:      [['http', 'http'], ['https', 'https']],
                    value:      json.server_protocol || ''
                }, {
                    xtype:      'textfield',
                    fieldLabel: AS.ARC.util.fontToBold('server.http_addr'),
                    labelWidth: labelWidth,
                    itemId:     'cfgServerHttpAddr',
                    value:      json.server_http_addr || ''
                }, {
                    xtype:      'numberfield',
                    fieldLabel: AS.ARC.util.fontToBold('server.http_port'),
                    labelWidth: labelWidth,
                    itemId:     'cfgServerHttpPort',
                    minValue:   1,
                    maxValue:   65535,
                    allowDecimals: false,
                    value:      json.server_http_port || 3000
                }, {
                    xtype:      'combobox',
                    fieldLabel: AS.ARC.util.fontToBold('auth.anonymous.enabled'),
                    labelWidth: labelWidth,
                    itemId:     'cfgAuthAnonEnabled',
                    editable:   false,
                    store:      [['true', 'true'], ['false', 'false']],
                    value:      json.auth_anonymous_enabled || ''
                }]
            }],
            dockedItems: [{
                xtype: 'toolbar',
                dock:  'bottom',
                ui:    'footer',
                items: [
                    { xtype: 'component', flex: 1 },
                    {
                        xtype:   'button',
                        text:    _S('GRAFANA', 'BTN_RESTART'),
                        cls:     'grafana-btn-white',
                        handler: function () { fn.restartDaemon(); }
                    },
                    {
                        xtype:   'button',
                        text:    _S('COMMON', 'APPLY'),
                        handler: function () { fn.saveSettingsTab(); }
                    }
                ]
            }]
        }));
    },

    saveSettingsTab: function () {
        var fn              = this,
            urlOverride     = fn.win.down('#grafanaLinkOverride'),
            serverProtocol  = fn.win.down('#cfgServerProtocol'),
            serverHttpAddr  = fn.win.down('#cfgServerHttpAddr'),
            serverHttpPort  = fn.win.down('#cfgServerHttpPort'),
            authAnonEnabled = fn.win.down('#cfgAuthAnonEnabled');

        fn.win.el.mask(_S('COMMON', 'APPLYING'));
        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'set', tab: 'settings' }),
            method: 'post',
            params: {
                web_url_override:     urlOverride     ? urlOverride.getValue()     : '',
                server_protocol:      serverProtocol  ? serverProtocol.getValue()  : '',
                server_http_addr:     serverHttpAddr  ? serverHttpAddr.getValue()  : '',
                server_http_port:     serverHttpPort  ? (serverHttpPort.getValue() || 3000) : 3000,
                auth_anonymous_enabled: authAnonEnabled ? authAnonEnabled.getValue() : ''
            },
            success: function () {
                fn.win.el.unmask();
                fn.switchTab('settings');
            },
            failure: function (json) {
                fn.win.el.unmask();
                AS.ARC.util.showMsgWindow({ 5000: _S('COMMON', 'SESSION_TIMEOUT') }, json, fn.win);
            }
        });
    },

    restartDaemon: function () {
        var fn = this;

        fn.win.el.mask(_S('COMMON', 'APPLYING'));
        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'restart' }),
            method: 'post',
            success: function () { fn.win.el.unmask(); },
            failure: function (json) {
                fn.win.el.unmask();
                AS.ARC.util.showMsgWindow({ 5000: _S('COMMON', 'SESSION_TIMEOUT') }, json, fn.win);
            }
        });
    },

    /* ── Configuration tab ───────────────────────────────────────────────── */
    renderConfigurationTab: function (cardPanel, json) {
        var fn = this;

        cardPanel.add(Ext.create('Ext.panel.Panel', {
            cls:        'as-page-panel app-cappysan-grafana',
            border:     false,
            layout:     'fit',
            items: [{
                xtype:      'textarea',
                itemId:     'grafanaIniEditor',
                cls:        'grafana-ini-editor',
                value:      json.grafana_ini || '',
                grow:       false,
                border:     false
            }],
            dockedItems: [{
                xtype: 'toolbar',
                dock:  'bottom',
                ui:    'footer',
                items: [
                    { xtype: 'component', flex: 1 },
                    {
                        xtype:   'button',
                        text:    _S('GRAFANA', 'BTN_RESTART'),
                        cls:     'grafana-btn-white',
                        handler: function () { fn.restartDaemon(); }
                    },
                    {
                        xtype:   'button',
                        text:    _S('COMMON', 'APPLY'),
                        handler: function () { fn.saveConfigurationTab(); }
                    }
                ]
            }]
        }));
    },

    saveConfigurationTab: function () {
        var fn      = this,
            editor  = fn.win.down('#grafanaIniEditor');

        fn.win.el.mask(_S('COMMON', 'APPLYING'));
        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'set', tab: 'configuration' }),
            method: 'post',
            params: {
                grafana_ini: editor ? editor.getValue() : ''
            },
            success: function () {
                fn.win.el.unmask();
                fn.switchTab('configuration');
            },
            failure: function (json) {
                fn.win.el.unmask();
                AS.ARC.util.showMsgWindow({ 5000: _S('COMMON', 'SESSION_TIMEOUT') }, json, fn.win);
            }
        });
    },

    /* ── Apache tab ──────────────────────────────────────────────────────── */
    renderApacheTab: function (cardPanel, json) {
        var fn = this;

        cardPanel.add(Ext.create('Ext.panel.Panel', {
            cls:        'as-page-panel app-cappysan-grafana',
            border:     false,
            layout:     'anchor',
            autoScroll: true,
            defaults:   { anchor: '100%' },
            items: [{
                xtype:    'fieldset',
                title:    _S('GRAFANA', 'SECTION_APACHE_SETTINGS'),
                defaults: { anchor: '100%', msgTarget: AS.ARC.config.msgTarget },
                items: [{
                    xtype: 'displayfield',
                    value: _S('GRAFANA', 'NOTICE_HOSTS_PERSISTENCE')
                }, {
                    xtype: 'displayfield',
                    value: _S('GRAFANA', 'NOTICE_APACHE_SITES')
                }, {
                    xtype:      'textfield',
                    fieldLabel: _S('GRAFANA', 'LABEL_APACHE_HOSTNAME'),
                    itemId:     'apacheHostname',
                    emptyText:  'grafana',
                    value:      json.apache_hostname || ''
                }, {
                    xtype:      'textfield',
                    fieldLabel: _S('GRAFANA', 'LABEL_APACHE_FQDN'),
                    itemId:     'apacheFqdn',
                    emptyText:  '${hostname}.${domain}',
                    value:      json.apache_fqdn || ''
                }, {
                    xtype: 'displayfield',
                    value: _S('GRAFANA', 'LABEL_APACHE_PLACEHOLDERS')
                }, {
                    xtype:      'textfield',
                    fieldLabel: _S('GRAFANA', 'LABEL_APACHE_REDIRECT'),
                    itemId:     'apacheRedirect',
                    emptyText:  'https://${server_fqdn}/',
                    value:      json.apache_redirect_to || ''
                }, {
                    xtype:      'textfield',
                    fieldLabel: _S('GRAFANA', 'LABEL_APACHE_PROXY_TO'),
                    itemId:     'apacheProxyTo',
                    emptyText:  'https://127.0.0.1:3000/',
                    value:      json.apache_proxy_to || ''
                }]
            }],
            dockedItems: [{
                xtype: 'toolbar',
                dock:  'bottom',
                ui:    'footer',
                items: [
                    { xtype: 'component', flex: 1 },
                    {
                        xtype:   'button',
                        text:    _S('COMMON', 'APPLY'),
                        handler: function () { fn.saveApacheTab(); }
                    }
                ]
            }]
        }));
    },

    saveApacheTab: function () {
        var fn       = this,
            hostname = fn.win.down('#apacheHostname'),
            fqdn     = fn.win.down('#apacheFqdn'),
            redirect = fn.win.down('#apacheRedirect'),
            proxyTo  = fn.win.down('#apacheProxyTo');

        fn.win.el.mask(_S('COMMON', 'APPLYING'));
        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'set', tab: 'apache' }),
            method: 'post',
            params: {
                apache_hostname:    hostname ? hostname.getValue() : 'grafana',
                apache_fqdn:        fqdn     ? fqdn.getValue()     : '${hostname}.${domain}',
                apache_redirect_to: redirect ? redirect.getValue() : 'https://${server_fqdn}/',
                apache_proxy_to:    proxyTo  ? proxyTo.getValue()  : 'https://127.0.0.1:3000/'
            },
            success: function (json) {
                fn.win.el.unmask();
                if (json && json.warning) {
                    AS.ARC.msgWindow.show({ parentWin: fn.win, title: _S('COMMON', 'WARNING'), width: 400, height: 160, iconType: 'warn', asItems: [{ xtype: 'displayfield', value: json.warning }], fbar: [{ text: _S('COMMON', 'OK'), handler: function () { this.up('window').close(); } }] });
                }
                fn.switchTab('apache');
            },
            failure: function (json) {
                fn.win.el.unmask();
                AS.ARC.util.showMsgWindow({ 5000: _S('COMMON', 'SESSION_TIMEOUT') }, json, fn.win);
            }
        });
    },

    /* ── Layout ─────────────────────────────────────────────────────────── */
    getMainPanel: function () {
        var fn = this;

        return Ext.create('Ext.panel.Panel', {
            itemId: 'main',
            border: false,
            layout: 'border',
            items: [{
                region: 'west',
                itemId: 'westPanel',
                cls:    'as-selector-panel',
                border: false,
                width:  150,
                layout: 'fit',
                items:  [fn.getNavGrid()]
            }, {
                region: 'center',
                xtype:  'panel',
                itemId: 'cardPanel',
                border: false,
                layout: 'fit'
            }]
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
