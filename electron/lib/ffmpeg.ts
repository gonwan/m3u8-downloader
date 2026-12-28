import { createRequire } from 'node:module';
import ffmpeg from 'fluent-ffmpeg';
import log from 'electron-log/main';

const require = createRequire(import.meta.url);

const ffmpegInit = (ffPath: string | null) => {
    try {
        let ffmpegPath: string;
        if (ffPath) {
            ffmpegPath = ffPath;
        } else {
            /* require works, import does not. */
            ffmpegPath = require('ffmpeg-for-homebridge').replace('app.asar', 'app.asar.unpacked');
            //ffmpegPath = require('@ffmpeg-installer/ffmpeg').path.replace('app.asar', 'app.asar.unpacked');
            //ffmpegPath = require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');
        }
        ffmpeg.setFfmpegPath(ffmpegPath);
        log.info(`Using ffmpeg: ${ffmpegPath}`);
    } catch (err) {
        log.error('Failed to find ffmpeg', err);
        throw err;
    }
}

/**
 * Probe a media file.
 * @param file file to probe
 * @param workingDir working directory
 */
const ffmpegProbe = async (file: string,  workingDir: string) => {
    return new Promise<string[][]>((resolve, reject) => {
        let ff = ffmpeg({
            logger: console,
            cwd: workingDir
        });
        let videoDetails: string[] = [];
        let audioDetails: string[] = [];
        ff
            .input(file)
            /* null output */
            .outputOptions('-c', 'copy')
            .outputOptions('-f', 'null')
            .output('-')
            .on('start', (cmdline) => {
                log.verbose(`Running ffmpeg probe: ${cmdline}`);
            })
            .on('end', () => {
                log.info('Probe finished!');
                resolve([ videoDetails, audioDetails ]);
            })
            .on('error', (err) => {
                log.error('Probe failed!');
                reject(err);
            })
            .on('codecData', (data) => {
                videoDetails = data.video_details ?? [];
                audioDetails = data.audio_details ?? [];
            })
            .on('stderr', (stderrLine) => {
                //log.error(`Ffmpeg stderr: ${stderrLine}`);
            })
            .run();
    });
}

/**
 * Concat segments of media files.
 * @see https://trac.ffmpeg.org/wiki/Concatenate
 * @see https://www.ffmpeg.org/ffmpeg.html#Stream-selection
 * @param files input files to concat
 * @param files2 another set of input files to concat
 * @param outputFile output file without extension
 * @param workingDir working directory
 * @param codec video/audio codec or format
 */
const ffmpegConcat = async (files: string[], files2: string[], outputFile: string, workingDir: string, codec: string) => {
    return new Promise<string[][]>((resolve, reject) => {
        let hasAudio = files2 && files2.length > 0;
        let protocol = 'concat:' + files.join('|');
        let ff = ffmpeg(
            {
                logger: console,
                cwd: workingDir
            })
            .input(protocol);
        if (hasAudio) {
            protocol = 'concat:' + files2.join('|');
            ff = ff.input(protocol);
        }
        switch (codec) {
            case 'h264':
            case 'h265':
            case 'av1':
                ff = ff.addOptions([
                        '-map 0:v?',
                        hasAudio ? '-map 1:a?' : '-map 0:a?',
                        '-map 0:s?',
                        '-c copy'
                    ])
                    .output(`${outputFile}.mp4`)
                break;
            case 'mpegts':
                ff = ff.addOptions([
                        '-map 0',
                        '-c copy',
                        '-copy_unknown',
                        '-f mpegts'
                    ])
                    .output(`${outputFile}.ts`);
                break;
            case 'fmp4': /* actually produces a standard mp4, not fmp4. */
                ff = ff.addOptions([
                        '-map 0',
                        '-c copy',
                        '-copy_unknown',
                        '-f mp4'
                    ])
                    .output(`${outputFile}.mp4`);
                break;
            case 'm4a':
                ff = ff.addOptions([
                        '-map 0:a',
                        '-c copy',
                        '-copy_unknown',
                        '-f mp4'
                    ])
                    .output(`${outputFile}.m4a`);
                break;
            default:
                break;
        }
        let videoDetails: string[] = [];
        let audioDetails: string[] = [];
        ff
            .on('start', (cmdline) => {
                log.verbose(`Running ffmepg concat in ${codec} codec: ${cmdline}`);
            })
            .on('end', () => {
                log.info('Ffmpeg concat finished!');
                resolve([ videoDetails, audioDetails ]);
            })
            .on('error', (err) => {
                log.error('Ffmpeg concat failed!');
                reject(err);
            })
            .on('codecData', (data) => {
                videoDetails = data.video_details ?? [];
                audioDetails = data.audio_details ?? [];
            })
            .on('stderr', (stderrLine) => {
                //log.error(`Ffmpeg stderr: ${stderrLine}`);
            })
            .run();
    });
}

export { ffmpegInit, ffmpegProbe, ffmpegConcat };
