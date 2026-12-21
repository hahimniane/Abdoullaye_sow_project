import 'package:flutter/material.dart';

import '../data/country_catalog.dart'
    show foldForSearch, localizedCountryNameById;
import '../l10n/app_localizations.dart';
import '../models/destination_country.dart';

/// The country's name in the person's language: "Guinée" on a French phone.
String _nameOf(DestinationCountry country, Locale locale) =>
    localizedCountryNameById(country.id, country.name, locale);

class SearchableDestinationCountryField extends StatelessWidget {
  const SearchableDestinationCountryField({
    super.key,
    required this.countries,
    required this.value,
    required this.onChanged,
    required this.label,
    required this.requiredMessage,
    this.required = true,
  });

  final List<DestinationCountry> countries;
  final DestinationCountry? value;
  final ValueChanged<DestinationCountry> onChanged;
  final String label;
  final String requiredMessage;

  /// False for an optional field: an empty value is valid.
  final bool required;

  Future<void> _showPicker(BuildContext context) async {
    final selected = await showModalBottomSheet<DestinationCountry>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (context) =>
          _DestinationCountrySheet(countries: countries, selectedId: value?.id),
    );
    if (selected != null) onChanged(selected);
  }

  @override
  Widget build(BuildContext context) {
    return FormField<DestinationCountry>(
      initialValue: value,
      validator: (_) => required && value == null ? requiredMessage : null,
      builder: (field) {
        return InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: countries.isEmpty ? null : () => _showPicker(context),
          child: InputDecorator(
            decoration: InputDecoration(
              labelText: label,
              errorText: field.errorText,
              suffixIcon: const Icon(Icons.search),
              border: InputBorder.none,
            ),
            child: value == null
                ? Text(
                    label,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                    ),
                  )
                : _CountryOption(country: value!),
          ),
        );
      },
    );
  }
}

class _DestinationCountrySheet extends StatefulWidget {
  const _DestinationCountrySheet({
    required this.countries,
    required this.selectedId,
  });

  final List<DestinationCountry> countries;
  final String? selectedId;

  @override
  State<_DestinationCountrySheet> createState() =>
      _DestinationCountrySheetState();
}

class _DestinationCountrySheetState extends State<_DestinationCountrySheet> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = Localizations.localeOf(context);
    final query = foldForSearch(_query.trim());
    // Found by the name shown, by the English name and by the code, with or
    // without accents: "Guinée", "guinee", "Guinea" and "GN" are one country.
    final filtered = [
      for (final country in widget.countries)
        if (query.isEmpty ||
            foldForSearch(_nameOf(country, locale)).contains(query) ||
            foldForSearch(country.name).contains(query) ||
            foldForSearch(country.displayCode).contains(query))
          country,
    ];
    if (locale.languageCode == 'fr') {
      filtered.sort(
        (a, b) => foldForSearch(
          _nameOf(a, locale),
        ).compareTo(foldForSearch(_nameOf(b, locale))),
      );
    }

    return FractionallySizedBox(
      heightFactor: 0.78,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 12),
            child: TextField(
              autofocus: true,
              decoration: InputDecoration(
                hintText: l10n.prqSearchCountry,
                prefixIcon: const Icon(Icons.search),
              ),
              onChanged: (value) => setState(() => _query = value),
            ),
          ),
          Expanded(
            child: filtered.isEmpty
                ? Center(child: Text(l10n.noMatchFor(_query.trim())))
                : ListView.separated(
                    padding: const EdgeInsets.fromLTRB(12, 0, 12, 24),
                    itemCount: filtered.length,
                    separatorBuilder: (_, _) => const Divider(height: 1),
                    itemBuilder: (context, index) {
                      final country = filtered[index];
                      return ListTile(
                        leading: Text(
                          country.flagEmoji,
                          style: const TextStyle(fontSize: 24),
                        ),
                        title: Text(_nameOf(country, locale)),
                        subtitle: country.displayCode.isEmpty
                            ? null
                            : Text(country.displayCode),
                        trailing: country.id == widget.selectedId
                            ? const Icon(Icons.check_circle)
                            : null,
                        onTap: () => Navigator.of(context).pop(country),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

class _CountryOption extends StatelessWidget {
  const _CountryOption({required this.country});

  final DestinationCountry country;

  @override
  Widget build(BuildContext context) {
    final name = _nameOf(country, Localizations.localeOf(context));
    return Row(
      children: [
        Text(country.flagEmoji, style: const TextStyle(fontSize: 20)),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            country.displayCode.isEmpty
                ? name
                : '$name (${country.displayCode})',
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }
}
