import { compareImages } from './compare.mjs';

onmessage = ({ data: { id, a, b, tolerance } }) => {
  try {
    const result = compareImages(a, b, tolerance);
    postMessage({ id, result }, [result.mask.buffer, result.flatMask.buffer]);
  } catch (error) { postMessage({ id, error: error.message }); }
};
