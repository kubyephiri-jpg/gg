if (typeof Object.hasOwn !== 'function') {
    Object.defineProperty(Object, 'hasOwn', {
        configurable: true,
        writable: true,
        value: (object, property) => Object.prototype.hasOwnProperty.call(object, property),
    });
}
const getAtIndex = (length, index) => {
    const integer = Number.isNaN(index) ? 0 : Math.trunc(index);
    const relativeIndex = integer < 0 ? length + integer : integer;
    return relativeIndex < 0 || relativeIndex >= length ? undefined : relativeIndex;
};
const arrayPrototype = Array.prototype;
if (typeof arrayPrototype.at !== 'function') {
    Object.defineProperty(Array.prototype, 'at', {
        configurable: true,
        writable: true,
        value(index) {
            const relativeIndex = getAtIndex(this.length, index);
            return relativeIndex === undefined ? undefined : this[relativeIndex];
        },
    });
}
const stringPrototype = String.prototype;
if (typeof stringPrototype.at !== 'function') {
    Object.defineProperty(String.prototype, 'at', {
        configurable: true,
        writable: true,
        value(index) {
            const characters = Array.from(this);
            const relativeIndex = getAtIndex(characters.length, index);
            return relativeIndex === undefined ? undefined : characters[relativeIndex];
        },
    });
}
if (typeof arrayPrototype.findLast !== 'function') {
    Object.defineProperty(Array.prototype, 'findLast', {
        configurable: true,
        writable: true,
        value(predicate) {
            for (let index = this.length - 1; index >= 0; index -= 1) {
                if (predicate(this[index], index, this))
                    return this[index];
            }
            return undefined;
        },
    });
}
if (typeof arrayPrototype.findLastIndex !== 'function') {
    Object.defineProperty(Array.prototype, 'findLastIndex', {
        configurable: true,
        writable: true,
        value(predicate) {
            for (let index = this.length - 1; index >= 0; index -= 1) {
                if (predicate(this[index], index, this))
                    return index;
            }
            return -1;
        },
    });
}
const typedArrayConstructors = [
    Int8Array,
    Uint8Array,
    Uint8ClampedArray,
    Int16Array,
    Uint16Array,
    Int32Array,
    Uint32Array,
    Float32Array,
    Float64Array,
    ...(typeof BigInt64Array === 'undefined' ? [] : [BigInt64Array]),
    ...(typeof BigUint64Array === 'undefined' ? [] : [BigUint64Array]),
];
for (const TypedArray of typedArrayConstructors) {
    const prototype = TypedArray.prototype;
    if (!prototype.at) {
        Object.defineProperty(prototype, 'at', {
            configurable: true,
            writable: true,
            value(index) {
                const relativeIndex = getAtIndex(this.length, index);
                return relativeIndex === undefined ? undefined : this[relativeIndex];
            },
        });
    }
}
if (typeof globalThis.structuredClone !== 'function') {
    Object.defineProperty(globalThis, 'structuredClone', {
        configurable: true,
        writable: true,
        value: (value) => JSON.parse(JSON.stringify(value)),
    });
}
