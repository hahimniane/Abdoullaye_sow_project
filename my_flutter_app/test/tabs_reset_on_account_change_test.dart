import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/screens/customer_home_screen.dart';

/// Simulator check 01/02/2027: after Settings > Logout the Activity tab still
/// showed the last customer's request (L- code, Call and Cancel buttons).
/// The next person on a shared phone must never see it.
void main() {
  bool reset(String? prev, String? uid, {bool anon = false}) =>
      shouldResetTabsOnAccountChange(
        previousAccountUid: prev,
        uid: uid,
        isAnonymous: anon,
      );

  test('a signed-in customer signing out resets every tab', () {
    expect(reset('cust-1', null), isTrue);
  });

  test('signing out into a guest session resets every tab', () {
    expect(reset('cust-1', 'guest-9', anon: true), isTrue);
  });

  test('another account signing in resets every tab', () {
    expect(reset('cust-1', 'cust-2'), isTrue);
  });

  test('the same account (a rebuild or token refresh) keeps the tabs', () {
    expect(reset('cust-1', 'cust-1'), isFalse);
  });

  test('a guest signing in part-way through a flow keeps it', () {
    expect(reset(null, 'cust-1'), isFalse);
    expect(reset(null, 'guest-9', anon: true), isFalse);
    expect(reset(null, null), isFalse);
  });
}
