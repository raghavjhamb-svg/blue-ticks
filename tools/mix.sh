#!/bin/sh
# Mixes voice, music and location sound. usage: tools/mix.sh <source-folder>
set -e
cd "$1/audio"
CHIME="aevalsrc='0.22*exp(-5*t)*sin(2*PI*659.25*t)+0.2*gte(t,0.11)*exp(-4*(t-0.11))*sin(2*PI*987.77*t)|0.22*exp(-5*t)*sin(2*PI*659.25*t)+0.2*gte(t,0.11)*exp(-4*(t-0.11))*sin(2*PI*987.77*t)':d=1.6:s=44100:c=stereo"
POP="aevalsrc='0.16*exp(-38*t)*sin(2*PI*(520+900*t)*t)|0.16*exp(-38*t)*sin(2*PI*(520+900*t)*t)':d=0.25:s=44100:c=stereo"
at() { echo "adelay=$1:all=1"; }
# 30-second film. The room's clock fades out as the ticks turn blue at 14s.
ffmpeg -v error -y -i vo1.mp3 -i vo2.mp3 -i vo3.mp3 -i vo6.mp3 -i vo7.mp3 -i vo8.mp3 -i music.mp3 -i room.mp3 -i type.mp3 -i cabin.mp3 \
 -f lavfi -i "$CHIME" -f lavfi -i "$POP" -f lavfi -i "$POP" -filter_complex "
 [0]$(at 700)[a];[1]$(at 3500)[b];[2]$(at 7000)[c];[3]$(at 17500)[d];[4]$(at 22300)[e];[5]$(at 27100)[f];
 [6]volume=0.75[m];[7]atrim=0:25.5,volume=15dB,volume='if(lt(t,13.6),1,max(0.3,1-(t-13.6)*2))':eval=frame,afade=t=out:st=25.2:d=0.3[r];
 [8]atrim=0:2.9,volume=0.9,$(at 6500)[k];[9]atrim=0:4.6,volume=0.45,afade=t=in:d=0.25,$(at 25400)[j];
 [10]$(at 14000)[x];[11]$(at 17600)[p];[12]$(at 19500)[q];
 [a][b][c][d][e][f][m][r][k][j][x][p][q]amix=inputs=13:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=14,aresample=48000,aformat=channel_layouts=stereo,afade=t=out:st=29.3:d=0.7[o]" -map "[o]" -t 30 film.wav
# 15-second vertical cut: same music, entering so its turn lands on the blue ticks at 6.8s.
ffmpeg -v error -y -i vo1.mp3 -i vo2.mp3 -i vo3.mp3 -i vo6.mp3 -i vo8.mp3 -ss 7.2 -i music.mp3 -i room.mp3 -i cabin.mp3 \
 -f lavfi -i "$CHIME" -f lavfi -i "$POP" -f lavfi -i "$POP" -filter_complex "
 [0]$(at 200)[a];[1]$(at 2200)[b];[2]$(at 4700)[c];[3]$(at 9200)[d];[4]$(at 12550)[f];
 [5]volume=0.75[m];[6]atrim=0:12,volume=15dB,volume='if(lt(t,6.5),1,max(0.3,1-(t-6.5)*2))':eval=frame[r];[7]atrim=0:3.1,volume=0.45,afade=t=in:d=0.2,$(at 11900)[j];
 [8]$(at 6800)[x];[9]$(at 9220)[p];[10]$(at 10870)[q];
 [a][b][c][d][f][m][r][j][x][p][q]amix=inputs=11:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=14,aresample=48000,aformat=channel_layouts=stereo,afade=t=out:st=14.2:d=0.8[o]" -map "[o]" -t 15 cut.wav
# Any Hour: one voice read, cut so each line lands on its time of day. The gap after "Awake" is tightened.
# The last phrase sits just ahead of a finger snap at 15.5s, which otherwise blurs the word "be".
# The last number levels each line with the first, in dB. The music dips while she speaks.
cut() { echo "[0:a]atrim=$1:$2,volume=$4dB,asetpts=N/SR/TB,afade=t=in:d=0.02,areverse,afade=t=in:d=0.06,areverse,$(at $3)"; }
ffmpeg -v error -y -i any-hour-voice.m4a -filter_complex "
 $(cut 0 1.6 250 0.0)[a];$(cut 2.42 3.8 2950 5.0)[b];$(cut 4.65 5.7 5400 0.3)[c];$(cut 6.42 7.95 7700 1.4)[d];$(cut 8.5 9.62 10500 0.6)[e];$(cut 10.67 11.3 14000 0.2)[f];$(cut 12.12 13.2 14650 3.0)[g];
 [a][b][c][d][e][f][g]amix=inputs=7:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=14,aresample=48000,aformat=channel_layouts=stereo[o]" -map "[o]" any-hour-voice.mp3
ffmpeg -v error -y -ss 2 -i any-hour-music.m4a -i any-hour-voice.mp3 -filter_complex "[1]apad[v];[0:a][v]sidechaincompress=threshold=0.03:ratio=2.5:attack=15:release=250[o]" -map "[o]" -t 17.5 any-hour-music.mp3
