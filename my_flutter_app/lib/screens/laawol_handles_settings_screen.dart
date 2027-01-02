/// The settings of "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §3),
/// super admins.
library;

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/laawol_handles_admin.dart';
import '../services/package_request_service.dart' show RequestFailure;
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/package_request_widgets.dart';

class LaawolHandlesSettingsScreen extends StatefulWidget {
  const LaawolHandlesSettingsScreen({super.key, this.api});

  final LaawolHandlesAdminApi? api;

  @override
  State<LaawolHandlesSettingsScreen> createState() =>
      _LaawolHandlesSettingsScreenState();
}

class _LaawolHandlesSettingsScreenState
    extends State<LaawolHandlesSettingsScreen> {
  late final LaawolHandlesAdminApi _api =
      widget.api ?? FirebaseLaawolHandlesAdminApi();

  bool _loaded = false;
  Object? _error;
  bool _saving = false;
  bool _enabled = false;
  bool _auto = false;
  bool _whatsapp = false;
  final _days = TextEditingController();
  final _percent = TextEditingController();
  final _window = TextEditingController();
  final _fast = TextEditingController();
  final _phone = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final c in [_days, _percent, _window, _fast, _phone]) {
      c.dispose();
    }
    super.dispose();
  }

  void _fill(HandledSettings s) {
    _enabled = s.enabled;
    _auto = s.autoSend;
    _whatsapp = s.whatsappOn;
    _days.text = '${s.bothDays}';
    _percent.text = '${s.bothPercent}';
    _window.text = '${s.windowHours}';
    _fast.text = '${s.fastWindowHours}';
    _phone.text = s.callPhoneE164;
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final settings = await _api.settings();
      if (!mounted) return;
      setState(() {
        _fill(settings);
        _loaded = true;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error);
    }
  }

  Future<void> _save() async {
    if (_saving) return;
    final l10n = AppLocalizations.of(context)!;
    int read(TextEditingController c) => int.tryParse(c.text.trim()) ?? -1;
    final settings = HandledSettings(
      enabled: _enabled,
      autoSend: _auto,
      whatsappOn: _whatsapp,
      bothDays: read(_days),
      bothPercent: read(_percent),
      windowHours: read(_window),
      fastWindowHours: read(_fast),
      callPhoneE164: _phone.text.replaceAll(RegExp(r'[\s()\-.]'), ''),
    );
    if (!settings.valid) {
      AppHaptics.refuse();
      showErrorSnackBar(context, l10n.lhErrHandledSettingsInvalid);
      return;
    }
    setState(() => _saving = true);
    try {
      final saved = await _api.saveSettings(settings);
      if (!mounted) return;
      AppHaptics.commit();
      setState(() => _fill(saved));
      showSuccessSnackBar(context, l10n.lhSaved);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, l10n.prqErrGeneric);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    Widget number(Key key, TextEditingController c, String? label) => Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.md),
      child: TextField(
        key: key,
        controller: c,
        keyboardType: TextInputType.number,
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(labelText: label, errorMaxLines: 3),
      ),
    );
    Widget line(String text) => Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Text(text, style: const TextStyle(color: AppColors.ink)),
    );
    return Scaffold(
      backgroundColor: AppColors.cream,
      appBar: AppBar(title: Text(l10n.lhAdminTitle)),
      body: !_loaded
          ? Center(
              child: _error == null
                  ? const CircularProgressIndicator()
                  : RequestLoadFailed(
                      message: requestErrorText(l10n, _error!),
                      onRetry: _load,
                    ),
            )
          : Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 720),
                child: ListView(
                  key: const Key('handled-settings-list'),
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  children: [
                    SwitchListTile(
                      key: const Key('handled-set-enabled'),
                      contentPadding: EdgeInsets.zero,
                      title: Text(l10n.lhSetEnabled),
                      value: _enabled,
                      onChanged: (v) => setState(() => _enabled = v),
                    ),
                    SwitchListTile(
                      key: const Key('handled-set-auto'),
                      contentPadding: EdgeInsets.zero,
                      title: Text(l10n.lhSetAuto),
                      value: _auto,
                      onChanged: (v) => setState(() => _auto = v),
                    ),
                    SwitchListTile(
                      key: const Key('handled-set-whatsapp'),
                      contentPadding: EdgeInsets.zero,
                      title: Text(l10n.lhSetWhatsApp),
                      value: _whatsapp,
                      onChanged: (v) => setState(() => _whatsapp = v),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    line(l10n.lhSetDays(_days.text)),
                    number(const Key('handled-set-days'), _days, null),
                    line(l10n.lhSetPercent(_percent.text)),
                    number(const Key('handled-set-percent'), _percent, null),
                    number(
                      const Key('handled-set-window'),
                      _window,
                      l10n.lhSetWindow,
                    ),
                    number(
                      const Key('handled-set-fast'),
                      _fast,
                      l10n.lhSetFastWindow,
                    ),
                    TextField(
                      key: const Key('handled-set-phone'),
                      controller: _phone,
                      keyboardType: TextInputType.phone,
                      decoration: InputDecoration(
                        labelText: l10n.lhSetPhone,
                        hintText: '+1...',
                      ),
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    RequestPrimaryButton(
                      key: const Key('handled-set-save'),
                      label: l10n.lhSave,
                      busy: _saving,
                      onTap: _saving ? null : _save,
                    ),
                  ],
                ),
              ),
            ),
    );
  }
}
