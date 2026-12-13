class Profile {
  const Profile({
    required this.uid,
    required this.role,
    required this.name,
    required this.email,
    required this.phone,
    required this.institution,
    required this.address,
    required this.version,
  });

  factory Profile.fromJson(Map<String, dynamic> json) => Profile(
    uid: json['uid'] as String,
    role: json['role'] as String,
    name: json['name'] as String,
    email: json['email'] as String,
    phone: json['phone'] as String?,
    institution: json['institution'] as String?,
    address: json['address'] as String?,
    version: json['version'] as int,
  );

  final String uid;
  final String role;
  final String name;
  final String email;
  final String? phone;
  final String? institution;
  final String? address;
  final int version;

  bool get isAdmin => role == 'ADMIN';
}
