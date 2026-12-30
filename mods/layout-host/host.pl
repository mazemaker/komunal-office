#!/usr/bin/perl
# What the layout-host mod asks of this Mac. Each call answers once and ends; "wait" sleeps until something changes.
#
#   host.pl find <folder>    the Expo project a space's folder belongs to: { folder } or {}
#   host.pl state <project>  { name, sdk, hostSdk, installed, missing: [names], port, up, told, showing }
#   host.pl wait <told>      sleeps until Layout Host tells something other than <told>, at most a minute: { up, told }
#   host.pl free             a port for a new Metro: { port }
#   host.pl open <port>      waits for the Metro there, then opens its project in Layout Host, behind the other windows: {} or { error }
#   host.pl front            brings Layout Host's window to the front
use strict;
use warnings;
use Cwd qw(realpath);
use JSON::PP;

my $host = "$ENV{HOME}/Developer/expo-layout-mac";   # Layout Host's own folder
my $key = "io.screenagers.layout.state";             # LayoutMenu.m says what its number holds
my $json = JSON::PP->new->canonical;
my ($do, $arg) = @ARGV;

sub answer { print $json->encode($_[0]), "\n"; exit 0 }
sub run { open(my $p, "-|", @_) or return ""; local $/; my $out = <$p>; close $p; $out // "" }
sub slurp { open(my $f, "<", $_[0]) or return undef; local $/; <$f> }
sub object { my $text = slurp($_[0]) // return undef; my $o = eval { $json->decode($text) }; ref $o eq "HASH" ? $o : undef }
sub is_expo { my ($at) = @_; my $p = object("$at/package.json"); $p && $p->{dependencies}{expo} && grep { -e "$at/$_" } qw(app.json app.config.js app.config.ts) }

sub up { run("/usr/bin/pgrep", "-x", "LayoutHost") =~ /^\d/ ? JSON::PP::true : JSON::PP::false }
sub told { run("/usr/bin/notifyutil", "-g", $key) =~ /(\d+)\s*$/ ? $1 + 0 : 0 }

# port => folder, of every node that serves something
sub servers {
  my (%ports, $pid);
  for (split /\n/, run("/usr/sbin/lsof", "-nP", "-iTCP", "-sTCP:LISTEN", "-a", "-c", "node", "-Fpn")) {
    if (/^p(\d+)/) { $pid = $1 } elsif (/^n.*:(\d+)$/) { $ports{$1} = $pid }
  }
  return {} unless %ports;
  my %folder;
  my %pids = map { $_ => 1 } values %ports;
  for (split /\n/, run("/usr/sbin/lsof", "-a", "-d", "cwd", "-p", join(",", keys %pids), "-Fpn")) {
    if (/^p(\d+)/) { $pid = $1 } elsif (/^n(.*)/) { $folder{$pid} = $1 }
  }
  return { map { $_ => $folder{$ports{$_}} // "" } keys %ports };
}

# A folder's name, with the one above it where it says little ("shop/mobile").
sub name {
  my @parts = split m{/}, $_[0];
  return $parts[-1] =~ /^(?:app|apps|mobile|native|client|frontend|expo)$/i && @parts > 2 ? "$parts[-2]/$parts[-1]" : $parts[-1];
}

sub major { ($_[0] // "") =~ /(\d+)/ ? $1 + 0 : undef }

# The names of the pods a package brings.
sub pods { map { m{([^/]+)\.podspec$} } glob("'$_[0]'/*.podspec '$_[0]'/ios/*.podspec") }

if ($do eq "find") {
  answer({}) unless -x "$host/buka.sh" && defined $arg;
  my $folder = realpath($arg) // answer({});
  # The home folder and what holds it are no project, and looking into every folder there would ask for permissions.
  answer({}) if index("$ENV{HOME}/", "$folder/") == 0;
  for (my $at = $folder; length $at > length $ENV{HOME}; $at =~ s{/[^/]*$}{}) { answer({ folder => $at }) if is_expo($at) }
  # One folder down, for a repository with its app beside a server; several mean a folder of projects.
  my @below = grep { is_expo($_) } map { s{/package\.json$}{}r } glob("'$folder'/*/package.json");
  answer(@below == 1 ? { folder => $below[0] } : {});
}

if ($do eq "state") {
  my $package = object("$arg/package.json") // answer({ error => "No package.json in $arg" });
  my $built = slurp("$host/ios/Podfile.lock") // "";
  my %built = map { $_ => 1 } $built =~ /^  - "?([^\s"\/]+)[^\n]* \(/mg;
  my $modules = "$arg/node_modules";
  my @missing;
  if (-d $modules) {
    for my $package_name (sort keys %{ $package->{dependencies} }) {
      my @pods = pods("$modules/$package_name");
      push @missing, $package_name if @pods && !grep { $built{$_} } @pods;
    }
    for my $local (glob("'$arg'/modules/*")) {
      my @pods = pods($local);
      push @missing, "modules/" . ($local =~ s{.*/}{}r) if @pods && !grep { $built{$_} } @pods;
    }
  }
  my $servers = servers();
  my $here = realpath($arg);
  my ($port) = sort { $a <=> $b } grep { $servers->{$_} eq $here } keys %$servers;
  # The number outlives a Layout Host that was killed while something waits for it.
  my $up = up();
  my $told = $up ? told() : 0;
  my $shown = $told >> 28 & 0xffff;
  answer({
    name => name($arg),
    sdk => major((object("$modules/expo/package.json") // {})->{version} // $package->{dependencies}{expo}),
    hostSdk => major((object("$host/node_modules/expo/package.json") // {})->{version}),
    installed => -d $modules ? JSON::PP::true : JSON::PP::false,
    missing => \@missing,
    port => $port ? $port + 0 : undef,
    up => $up,
    told => $told,
    showing => $shown && $servers->{$shown} ? name($servers->{$shown}) : undef,
  });
}

if ($do eq "wait") {
  # Registered first and read after, so nothing told in between is missed.
  my $pid = fork() // answer({ up => up(), told => told() });
  if (!$pid) { open(STDOUT, ">", "/dev/null"); exec("/usr/bin/notifyutil", "-1", $key) or exit 1 }
  $SIG{TERM} = $SIG{HUP} = $SIG{INT} = sub { kill "TERM", $pid; exit 0 };
  select(undef, undef, undef, 0.04);
  if (told() == ($arg // 0)) {
    local $SIG{ALRM} = sub { kill "TERM", $pid };
    alarm 55;
    waitpid($pid, 0);
    alarm 0;
  } else { kill "TERM", $pid; waitpid($pid, 0) }
  answer({ up => up(), told => told() });
}

if ($do eq "free") {
  my %taken = map { $_ => 1 } run("/usr/sbin/lsof", "-nP", "-iTCP", "-sTCP:LISTEN", "-Fn") =~ /^n.*:(\d+)$/mg;
  my $port = 8081;
  $port++ while $taken{$port};
  answer({ port => $port });
}

if ($do eq "open") {
  for (1 .. 90) {   # 45 seconds
    last if run("/usr/bin/curl", "-s", "-m", "2", "http://127.0.0.1:$arg/status") =~ /running/;
    answer({ error => "Metro didn't start. Its tab says why." }) if $_ == 90;
    select(undef, undef, undef, 0.5);
  }
  my $said = run("/bin/zsh", "-c", '"$0" "$1" 2>&1', "$host/buka.sh", $arg);
  answer($? ? { error => $said =~ s/\s+$//r || "Layout Host didn't open" } : {});
}

if ($do eq "front") {
  my ($app) = run("/bin/ps", "-axo", "command=") =~ m{^(/.*?/Layout Host\.app)/Wrapper/LayoutHost\.app/LayoutHost}m;
  exec("/usr/bin/open", "-a", $app) if $app;
  exit 1;
}

die "host.pl find|state|wait|free|open|front\n";
