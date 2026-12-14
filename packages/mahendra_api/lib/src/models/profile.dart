class Profile {
  const Profile({
    required this.uid,
    required this.nama,
    required this.email,
    required this.noHp,
    required this.instansi,
    required this.alamat,
    required this.role,
    required this.version,
  });

  factory Profile.fromJson(Map<String, dynamic> json) => Profile(
    uid: json['uid'] as String,
    nama: json['nama'] as String,
    email: json['email'] as String,
    noHp: json['noHp'] as String?,
    instansi: json['instansi'] as String?,
    alamat: json['alamat'] as String?,
    role: json['role'] as String,
    version: json['version'] as int,
  );

  final String uid;
  final String nama;
  final String email;
  final String? noHp;
  final String? instansi;
  final String? alamat;
  final String role;
  final int version;

  bool get isAdmin => role == 'admin';
}
