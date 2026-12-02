#!/usr/bin/perl
# The sub-agents Claude Code runs inside an agent (the Agent tool; they have no pane, so Herdr
# doesn't list them), for the office's helpers (main.js) and the Agents list (agents-cast):
#   perl subagents.pl HOME terminal...
# prints {"<terminal>": {"subs": [...], "chat"?: "<chat id>"} | {"unsure": true}} as JSON. An agent run
# as a herdr-chat chat (its host in herdr-chat's registry, <app home>/data/herdr-chat/chats) has its
# session file named there, and "chat" says so; else the session comes from herdr-core's resume note,
# and a side session (a recap) is followed back to its conversation.
# A sub-agent is one of <session>/subagents/agent-*.meta.json beside its transcript. It's running
# until its parent's transcript says it's over: a background one's <task-notification> naming its
# tool use, a foreground one's tool_result. One not written to for STALE seconds isn't running
# whatever the parent says; a finished one stays listed for KEEP seconds.
use strict;
use warnings;
use JSON::PP;

my ($home, @terms) = @ARGV;
my $now = time;
my $KEEP = 120;
my $STALE = 600;
my $TAIL = 8 << 20;    # how much of the parent's transcript is looked through for the end

sub tail_of {
  my ($f, $n) = @_;
  open(my $fh, '<', $f) or return '';
  my $size = -s $fh;
  seek($fh, $size > $n ? $size - $n : 0, 0);
  local $/;
  my $s = <$fh>;
  close $fh;
  return $s // '';
}
# The "derived-from" line near a transcript's head ('' when there is none, undef when the file isn't
# there yet). Claude Code puts a few lines (session-owner, a title) before it.
sub derived_line {
  my ($f) = @_;
  open(my $fh, '<', $f) or return undef;
  my $n = 0;
  while (my $l = <$fh>) { if ($l =~ /"type":"derived-from"/) { close $fh; return $l; } last if ++$n >= 12; }
  close $fh;
  return '';
}
sub json_file {
  my ($f) = @_;
  open(my $fh, '<', $f) or return undef;
  local $/;
  my $raw = <$fh>;
  close $fh;
  return eval { decode_json($raw) };
}
sub base { my ($p) = @_; $p =~ s{.*/}{}; return $p; }
sub short { my ($s, $n) = @_; $s =~ s/\s+/ /g; $s =~ s/^ | $//g; return length($s) > $n ? substr($s, 0, $n - 1) . "\x{2026}" : $s; }

# What a sub-agent is doing: its last tool call, as "Tool: what", or "" once it has answered.
sub doing {
  my ($f) = @_;
  my @lines = split /\n/, tail_of($f, 256 << 10);
  for my $l (reverse @lines) {
    next unless $l =~ /"type":"assistant"/;
    my $d = eval { decode_json($l) } or next;
    next unless ($d->{type} // '') eq 'assistant';    # not a hook's output that quotes one
    my @c = grep { ref $_ eq 'HASH' } @{ $d->{message}{content} || [] };
    my ($tu) = grep { ($_->{type} // '') eq 'tool_use' } reverse @c;
    return '' unless $tu;
    my $in = $tu->{input} || {};
    my $what = $in->{description} // ($in->{file_path} ? base($in->{file_path}) : undef)
      // $in->{pattern} // $in->{command} // $in->{url} // $in->{query} // $in->{prompt} // '';
    (my $name = $tu->{name} // '') =~ s/^mcp__.*?__//;
    $what = short("$what", 70);
    return $what eq '' ? $name : "$name: $what";
  }
  return '';
}

# herdr-chat's live hosts: terminal -> registry entry (the newest, when a restart left two). The app's
# home is where this script is installed (<app home>/mods/bullpen), else $HERDR_APP_HOME.
my $app = $ENV{HERDR_APP_HOME};
$app //= $1 if $0 =~ m{^(.+)/mods/bullpen/subagents\.pl$};
$app //= "$home/.config/herdr-app";
my %chat;
if (opendir(my $dh, "$app/data/herdr-chat/chats")) {
  for my $f (grep { /^[A-Za-z0-9_-]+\.json$/ } readdir $dh) {
    my $e = json_file("$app/data/herdr-chat/chats/$f") or next;
    next unless ref $e eq 'HASH' && $e->{terminal} && ($e->{pid} // '') =~ /^\d+$/ && kill(0, $e->{pid});
    my $had = $chat{ $e->{terminal} };
    $chat{ $e->{terminal} } = $e if !$had || ($e->{startedAt} // 0) > ($had->{startedAt} // 0);
  }
  closedir $dh;
}

my %out;
for my $t (@terms) {
  next if $t =~ m{[/.]};
  my ($dir, $sid);
  my $c = $chat{$t};
  if ($c) {
    # a chat: its host's session file (only Claude Code's sessions have sub-agent files)
    unless (($c->{provider} // '') eq 'claude' && ($c->{sessionFile} // '') =~ m{^(/.+)/([0-9a-f-]{36})\.jsonl$}) {
      $out{$t} = { subs => [], chat => $c->{chat} };
      next;
    }
    ($dir, $sid) = ($1, $2);
  } else {
    my $n = json_file("$home/.local/state/herdr-core-resume/default/$t.json") or next;
    next unless ($n->{agent} // '') eq 'claude' && $n->{session_id} && $n->{cwd};
    (my $proj = $n->{cwd}) =~ s/[^A-Za-z0-9]/-/g;
    $dir = "$home/.claude/projects/$proj";
    $sid = $n->{session_id};
    # Claude Code files a session under the folder it started in, which the note's cwd may not be
    if (!-e "$dir/$sid.jsonl") { my ($f) = glob("$home/.claude/projects/*/$sid.jsonl"); ($dir = $f) =~ s{/[^/]+$}{} if $f; }
  }
  my $sure = 1;
  for (1 .. ($c ? 0 : 3)) {    # a chat's host names the conversation itself
    my $l = derived_line("$dir/$sid.jsonl");
    if (!defined $l) { $sure = 0; last; }    # not written yet: maybe a side session starting
    last unless length $l;
    my $d = eval { decode_json($l) };
    # only a side session (a recap: via "subprocess") is its conversation; /clear writes a
    # "derived-from" too (via "clear"), for a conversation of its own
    my ($p) = map { $_->{id} } grep { ($_->{type} // '') eq 'claude_code_session' && ($_->{via} // '') eq 'subprocess' } @{ ($d && $d->{sessions}) || [] };
    last unless $p;
    $sid = $p;
  }
  if (!$sure) { $out{$t} = { unsure => JSON::PP::true }; next; }
  my $sd = "$dir/$sid/subagents";
  my @subs;
  if (opendir(my $dh, $sd)) {
    my @metas = grep { /^agent-[A-Za-z0-9]+\.meta\.json$/ } readdir $dh;
    closedir $dh;
    my $parent;
    for my $m (@metas) {
      (my $id = $m) =~ s/\.meta\.json$//;
      my @st = stat "$sd/$id.jsonl" or next;
      my $at = $st[9];
      next if $now - $at > $STALE + $KEEP;
      my $meta = json_file("$sd/$m") or next;
      my $tu = $meta->{toolUseId} // '';
      my $over = $now - $at > $STALE;
      if (!$over && $tu =~ /^[A-Za-z0-9_]+$/) {
        $parent //= tail_of("$dir/$sid.jsonl", $TAIL);
        $over = ($meta->{requestShape} // '') eq 'background'
          ? index($parent, "<tool-use-id>$tu</tool-use-id>") >= 0
          : index($parent, "\"tool_use_id\":\"$tu\"") >= 0;
        # one a sub-agent started reports to that sub-agent, not to the session
        $over = $now - $at > 60 if ($meta->{spawnDepth} // 1) > 1;
      }
      next if $over && $now - $at > $KEEP;
      my $model = $meta->{model} // '';
      $model =~ s/^claude-//;
      $model =~ s/-(\d+)-(\d+)$/ $1.$2/;
      push @subs, {
        id => $id,
        desc => $meta->{description} // '',
        type => $meta->{agentType} // '',
        model => $model,
        background => ($meta->{requestShape} // '') eq 'background' ? JSON::PP::true : JSON::PP::false,
        started => (stat "$sd/$m")[9] * 1000,
        at => $at * 1000,
        running => $over ? JSON::PP::false : JSON::PP::true,
        doing => $over ? '' : doing("$sd/$id.jsonl"),
      };
    }
  }
  @subs = sort { $a->{started} <=> $b->{started} } @subs;
  $out{$t} = { subs => \@subs, ($c ? (chat => $c->{chat}) : ()) };
}
print JSON::PP->new->canonical->encode(\%out);
