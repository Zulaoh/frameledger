import { changeKey, compareImages } from './compare.mjs';

onmessage = ({ data: { id, a, b, tolerance, ignore } }) => {
  try {
    const result = compareImages(a, b, tolerance, ignore);
    postMessage({ id, result, alike: changeKey(a, b, result), count: result.entries.length }, [result.mask.buffer, result.flatMask.buffer]);
  } catch (error) { postMessage({ id, error: error.message }); }
};
