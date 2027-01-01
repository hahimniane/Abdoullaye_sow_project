/// **Call customer** under the hidden-number lock line (docs/CALL_CUSTOMER.md):
/// staff call the customer of a request through Laawol while the number
/// stays hidden. The call itself is the Laawol calling screen
/// (`openLaawolCall` with a [LaawolCallTarget.toCustomer]).
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../l10n/app_localizations.dart';
import '../providers/auth_provider.dart';
import '../screens/laawol_call_screen.dart';
import '../screens/request_messages_screen.dart';
import '../services/laawol_call_engine.dart' show LaawolCallSupport;
import '../services/laawol_calls.dart';
import '../services/package_request_service.dart';
import '../services/package_requests.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';

/// The company's name for "Say: Hello, this is {company}.": the request's,
/// else the signed-in staff member's business.
String _businessNameOf(BuildContext context, PackageRequest request) {
  if (request.businessName.isNotEmpty) return request.businessName;
  try {
    return Provider.of<AuthProvider>(context, listen: false).businessName ?? '';
  } catch (_) {
    return '';
  }
}

/// The button and its small line; nothing when the number is visible, the
/// request is closed, or this phone cannot place calls.
class CallCustomerButton extends StatefulWidget {
  const CallCustomerButton({
    super.key,
    required this.request,
    required this.businessId,
    this.service,
    this.canCall,
  });

  final PackageRequest request;
  final String businessId;

  /// For "Messages with the customer" after the call.
  final PackageRequestService? service;

  /// [LaawolCallSupport.deviceCanCall] when null.
  final bool? canCall;

  @override
  State<CallCustomerButton> createState() => _CallCustomerButtonState();
}

class _CallCustomerButtonState extends State<CallCustomerButton> {
  bool _calling = false;

  Future<void> _call() async {
    if (_calling) return;
    final request = widget.request;
    AppHaptics.commit();
    setState(() => _calling = true);
    LaawolCallOutcome? outcome;
    try {
      outcome = await openLaawolCall(
        context,
        LaawolCallTarget.toCustomer(
          businessId: widget.businessId,
          businessName: _businessNameOf(context, request),
          requestId: request.id,
          customerName: request.senderName,
          canMessage: request.messages.showsTalk,
        ),
      );
    } finally {
      if (mounted) setState(() => _calling = false);
    }
    if (outcome == LaawolCallOutcome.sendMessage && mounted) {
      unawaited(
        openRequestMessages(
          context,
          requestId: request.id,
          asCustomer: false,
          businessId: widget.businessId,
          customerLanguage: request.customerLanguage,
          service: widget.service,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final request = widget.request;
    if (!customerCallShows(
      request,
      canCall: widget.canCall ?? LaawolCallSupport.deviceCanCall,
    )) {
      return const SizedBox.shrink();
    }
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      padding: const EdgeInsets.only(top: 6, bottom: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          OutlinedButton.icon(
            key: ValueKey('call-customer:${request.id}'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(44),
            ),
            onPressed: _calling ? null : _call,
            icon: const Icon(Icons.phone_outlined, size: 18),
            label: Text(l10n.cclCallCustomer),
          ),
          const SizedBox(height: 4),
          Text(
            l10n.cclThroughLaawol,
            key: ValueKey('call-customer-hint:${request.id}'),
            style: const TextStyle(
              fontSize: 12,
              height: 1.3,
              color: AppColors.muted,
            ),
          ),
        ],
      ),
    );
  }
}
